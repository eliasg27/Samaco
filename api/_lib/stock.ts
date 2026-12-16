// Regla de Samaco: un producto activo que se queda sin stock pasa a borrador (deja de verse en la tienda).
// Se marca con el tag `sin-stock-auto`; cuando vuelve a tener stock se activa solo y se le saca el tag. Los borradores sin
// ese tag nunca se tocan: los pasó a borrador una persona o todavía no se publicaron. Para que uno agotado no vuelva, sacarle el tag.
//
// Lo disparan: los avisos de Shopify "variante sin stock / con stock" (scripts/stock-setup.mjs), cada pedido creado
// por el checkout y una revisión diaria de todo (vercel.json → crons).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { m2PorCaja } from '../../src/lib/caja.js';
import { admin } from './shopify.js';

export const TAG_AGOTADO = 'sin-stock-auto';
/** false = los agotados pasan a borrador pero vuelven a la tienda a mano. */
const VUELVE_SOLO = true;

interface ProductoStock {
  id: string; title: string; status: string; tags: string[];
  caja: { value: string } | null;
  variants: { nodes: { inventoryQuantity: number | null; inventoryPolicy: string; inventoryItem: { tracked: boolean } }[] };
}

const CAMPOS = `id title status tags
  caja: metafield(namespace: "samaco", key: "m2_por_caja") { value }
  variants(first: 50) { nodes { inventoryQuantity inventoryPolicy inventoryItem { tracked } } }`;

/** Se puede vender al menos una unidad (en cerámicos, una caja entera: el stock viene en m²). Mismo criterio que `crear`. */
function seVende(p: ProductoStock): boolean {
  const unidad = m2PorCaja(p.title, p.caja?.value) ?? 1;
  return p.variants.nodes.some((v) => !v.inventoryItem.tracked || v.inventoryPolicy === 'CONTINUE' || Math.floor((v.inventoryQuantity ?? 0) / unidad) >= 1);
}

export type Cambio = 'a-borrador' | 'activar' | 'sacar-tag' | null;

export function queHacer(p: ProductoStock): Cambio {
  const marcado = p.tags.includes(TAG_AGOTADO);
  if (p.status === 'ACTIVE') return seVende(p) ? (marcado ? 'sacar-tag' : null) : 'a-borrador';
  if (p.status === 'DRAFT' && marcado && VUELVE_SOLO && seVende(p)) return 'activar';
  return null;
}

async function mutar(query: string, variables: Record<string, unknown>) {
  const r = await admin<Record<string, { userErrors: { message: string }[] }>>(query, variables);
  const errores = Object.values(r).flatMap((x) => x.userErrors);
  if (errores.length) throw new Error(errores.map((e) => e.message).join('; '));
}
const tag = (accion: 'tagsAdd' | 'tagsRemove', id: string) =>
  mutar(`mutation($id: ID!, $t: [String!]!) { ${accion}(id: $id, tags: $t) { userErrors { message } } }`, { id, t: [TAG_AGOTADO] });
const estado = (id: string, status: 'ACTIVE' | 'DRAFT') =>
  mutar(`mutation($p: ProductUpdateInput!) { productUpdate(product: $p) { userErrors { message } } }`, { p: { id, status } });

async function aplicar(p: ProductoStock): Promise<Cambio> {
  const cambio = queHacer(p);
  // El tag va antes de pasar a borrador y se saca después de activar: si algo se corta, nunca queda un agotado sin marcar.
  if (cambio === 'a-borrador') { await tag('tagsAdd', p.id); await estado(p.id, 'DRAFT'); }
  if (cambio === 'activar') await estado(p.id, 'ACTIVE');
  if (cambio === 'activar' || cambio === 'sacar-tag') await tag('tagsRemove', p.id);
  if (cambio) console.log('[stock]', cambio, p.title);
  return cambio;
}

/** Relee el producto en Shopify (no confía en el aviso, que puede llegar tarde o desordenado) y lo corrige si hace falta. */
export async function revisarProductos(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { nodes } = await admin<{ nodes: (ProductoStock | null)[] }>(
    `query($ids: [ID!]!) { nodes(ids: $ids) { ... on Product { ${CAMPOS} } } }`, { ids: [...new Set(ids)] });
  for (const p of nodes) if (p?.id) await aplicar(p);
}

/** Después de una venta. Nunca hace fallar el pedido: si algo sale mal, lo resuelven el aviso de Shopify o la revisión diaria. */
export async function revisarVendidos(variantIds: string[]): Promise<void> {
  try {
    const { nodes } = await admin<{ nodes: ({ product?: { id: string } } | null)[] }>(
      `query($ids: [ID!]!) { nodes(ids: $ids) { ... on ProductVariant { product { id } } } }`, { ids: variantIds });
    await revisarProductos(nodes.flatMap((n) => (n?.product ? [n.product.id] : [])));
  } catch (e) { console.error('[stock] venta', (e as Error).message); }
}

/** Recorre los activos y los agotados. `simular` = solo informa qué cambiaría. */
export async function revisarTodo(simular = false): Promise<{ revisados: number; cambios: { producto: string; cambio: string }[]; errores: number }> {
  const lista = new Map<string, ProductoStock>();
  for (const q of ['status:active', `tag:'${TAG_AGOTADO}'`]) {
    let after: string | null = null;
    do {
      const { products }: { products: { nodes: ProductoStock[]; pageInfo: { hasNextPage: boolean; endCursor: string } } } = await admin(
        `query($q: String!, $after: String) { products(first: 50, query: $q, after: $after) { nodes { ${CAMPOS} } pageInfo { hasNextPage endCursor } } }`, { q, after });
      for (const p of products.nodes) lista.set(p.id, p);
      after = products.pageInfo.hasNextPage ? products.pageInfo.endCursor : null;
    } while (after);
  }
  const cambios: { producto: string; cambio: string }[] = [];
  let errores = 0;
  for (const p of lista.values()) {
    try {
      const cambio = simular ? queHacer(p) : await aplicar(p);
      if (cambio) cambios.push({ producto: p.title, cambio });
    } catch (e) { errores++; console.error('[stock]', p.title, (e as Error).message); }
  }
  return { revisados: lista.size, cambios, errores };
}

/** Firma de los avisos de Shopify (HMAC del cuerpo con el secreto de la app). */
export function firmaValida(cuerpo: string, firma: string | null): boolean {
  const secreto = process.env.SHOPIFY_CLIENT_SECRET;
  if (!secreto || !firma) return false;
  const esperada = createHmac('sha256', secreto).update(cuerpo, 'utf8').digest();
  const recibida = Buffer.from(firma, 'base64');
  return recibida.length === esperada.length && timingSafeEqual(recibida, esperada);
}
