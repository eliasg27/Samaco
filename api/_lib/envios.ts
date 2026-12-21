// Mails que manda el sitio una vez por día (cron de vercel.json → GET /api/correo?enviar):
//  - Carrito sin terminar: a quien dejó su email en /pagar y no compró. Uno a las 3 h o más y otro 2 días después.
//  - Opinión: 10 días después de preparado el pedido. Necesita RESENA_URL (link de reseñas de Google).
//  - "Te extrañamos": clientes que aceptaron promociones en Shopify y no compran hace 90 días. Uno cada 180.
// Antes de mandar se anota el envío: si algo se corta, se pierde un mail pero nunca se manda dos veces.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { m2PorCaja, precioCaja } from '../../src/lib/caja.js';
import { enviar, probarConexion } from './correo.js';
import { borrarNotas, escribirNota, leerNota, listarNotas } from './notas.js';
import { mailCarrito, mailExtranamos, mailOpinion, SITIO, type Contenido, type ProductoMail } from './plantillas.js';
import { pagosSinPedido } from './revision.js';
import { admin, SE_VENDE } from './shopify.js';

const HORA = 3600_000, DIA = 24 * HORA;
/** Gmail admite unos 500 por día: lo que no entra hoy sale mañana. */
const MAX_POR_DIA = 100;
const CARRITO = 'mail-carrito', OPINION = 'mail-opinion', EXTRANAMOS = 'mail-extranamos', BAJA = 'mail-baja';

const hash = (email: string) => createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 32);
export const emailValido = (e: unknown): e is string => typeof e === 'string' && e.length <= 120 && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(e);
/** El nombre lo escribe cualquiera: solo letras, para que nadie use el mail para mandar otra cosa. */
export const nombreLimpio = (n: unknown) => (typeof n === 'string' && /^[\p{L}' -]{2,25}$/u.test(n.trim()) ? n.trim() : '');

// ─── Baja ────────────────────────────────────────────────────────────────────

const firmar = (dato: string) => createHmac('sha256', process.env.SHOPIFY_CLIENT_SECRET ?? '').update(`baja:${dato}`).digest('hex').slice(0, 32);
/** El link no lleva el email, solo su huella y el número de cliente. */
function urlBaja(email: string, clienteId = ''): string {
  const dato = `${hash(email)}.${clienteId.split('/').pop()}`;
  return `${SITIO}/api/correo?baja=${dato}.${firmar(dato)}`;
}
export function leerBaja(token: string): { huella: string; cliente: string } | null {
  const [huella, cliente, firma] = token.split('.');
  if (!process.env.SHOPIFY_CLIENT_SECRET || !/^[0-9a-f]{32}$/.test(huella ?? '') || !/^\d*$/.test(cliente ?? '') || firma?.length !== 32) return null;
  const esperada = Buffer.from(firmar(`${huella}.${cliente}`)), recibida = Buffer.from(firma);
  return esperada.length === recibida.length && timingSafeEqual(esperada, recibida) ? { huella, cliente } : null;
}
export async function darDeBaja({ huella, cliente }: { huella: string; cliente: string }): Promise<void> {
  await escribirNota(BAJA, huella, { t: Date.now() });
  await borrarNotas(CARRITO, [huella]);
  if (!cliente) return;
  const { customerEmailMarketingConsentUpdate: r } = await admin<{ customerEmailMarketingConsentUpdate: { userErrors: { message: string }[] } }>(
    `mutation($i: CustomerEmailMarketingConsentUpdateInput!) { customerEmailMarketingConsentUpdate(input: $i) { userErrors { message } } }`,
    { i: { customerId: `gid://shopify/Customer/${cliente}`, emailMarketingConsent: { marketingState: 'UNSUBSCRIBED' } } });
  if (r.userErrors.length) console.error('[correo] baja en Shopify:', r.userErrors.map((e) => e.message).join('; '));
}

// ─── Carrito ─────────────────────────────────────────────────────────────────

interface Linea { v: string; c: number }
interface Carrito { t: number; email: string; nombre: string; lineas: Linea[]; paso: 0 | 1 | 2; ult?: number }

export async function guardarCarrito(email: string, nombre: string, lineas: Linea[]): Promise<void> {
  const clave = hash(email);
  if (await leerNota(BAJA, clave)) return;
  const previo = await leerNota<Carrito>(CARRITO, clave);
  // Como mucho dos mails por mes por persona, aunque vuelva a armar el carrito.
  const sigue = previo?.valor.ult && Date.now() - previo.valor.ult < 30 * DIA;
  await escribirNota(CARRITO, clave, {
    t: Date.now(), email: email.trim().toLowerCase(), nombre, lineas, paso: sigue ? previo.valor.paso : 0, ...(sigue ? { ult: previo.valor.ult } : {}),
  } satisfies Carrito, previo?.digest ?? null);
}

interface Variante {
  id: string; price: string; inventoryQuantity: number | null; inventoryPolicy: string; inventoryItem: { tracked: boolean };
  product: { id: string; title: string; handle: string; status: string; featuredMedia: { preview: { image: { url: string } | null } | null } | null; contado: { value: string } | null; caja: { value: string } | null };
}
const CAMPOS_VARIANTE = `id price inventoryQuantity inventoryPolicy inventoryItem { tracked }
  product { id title handle status featuredMedia { preview { image { url(transform: { maxWidth: 160 }) } } }
    contado: metafield(namespace: "samaco", key: "precio_contado") { value } caja: metafield(namespace: "samaco", key: "m2_por_caja") { value } }`;

/** Con precio y stock de hoy; null si no se puede comprar. */
function aProducto(v: Variante | null, cantidad: number): (ProductoMail & { contado: number; id: string }) | null {
  if (!v?.product || !SE_VENDE.includes(v.product.status)) return null;
  const m2 = m2PorCaja(v.product.title, v.product.caja?.value);
  const stock = Math.floor((v.inventoryQuantity ?? 0) / (m2 ?? 1));
  if (v.inventoryItem.tracked && v.inventoryPolicy === 'DENY' && stock < cantidad) return null;
  const lista = Math.round(m2 ? precioCaja(Number(v.price), m2) : Number(v.price));
  const contado = Math.round(v.product.contado ? precioCaja(Number(v.product.contado.value), m2 ?? 1) : lista * 0.85);
  const unidad = m2 ? (cantidad === 1 ? 'caja' : 'cajas') : (cantidad === 1 ? 'unidad' : 'unidades');
  return {
    id: v.product.id, nombre: v.product.title, imagen: v.product.featuredMedia?.preview?.image?.url, url: `${SITIO}/productos/${v.product.handle}`,
    precio: lista * cantidad, contado: contado * cantidad, cantidad: `${cantidad} ${unidad}`,
  };
}

interface Salida { para: string; clienteId?: string; tipo: string; contenido: (baja: string) => Contenido; reservar: () => Promise<boolean> }

async function carritos(): Promise<Salida[]> {
  const ahora = Date.now();
  const salidas: Salida[] = [];
  const borrar: string[] = [];
  for (const { key, valor: c, digest } of await listarNotas<Carrito>(CARRITO)) {
    if (ahora - c.t > 10 * DIA && (!c.ult || ahora - c.ult > 30 * DIA)) { borrar.push(key); continue; }
    // El margen de 4 h es porque la tarea diaria no corre siempre al mismo minuto.
    const toca = c.paso === 0 ? ahora - c.t < 5 * DIA : c.paso === 1 && ahora - c.ult! > 2 * DIA - 4 * HORA && ahora - c.t < 10 * DIA;
    if (!toca || ahora - c.t < 3 * HORA) continue;
    const { orders } = await admin<{ orders: { nodes: { id: string }[] } }>(
      'query($q: String!) { orders(first: 1, query: $q) { nodes { id } } }', { q: `email:"${c.email}" created_at:>="${new Date(c.t - HORA).toISOString()}"` });
    if (orders.nodes.length) { borrar.push(key); continue; }
    if ((await pagosSinPedido(c.email, new Set())).some((p) => p.tono !== 'mal')) continue; // pago en revisión
    const { nodes } = await admin<{ nodes: (Variante | null)[] }>(`query($ids: [ID!]!) { nodes(ids: $ids) { ... on ProductVariant { ${CAMPOS_VARIANTE} } } }`, { ids: c.lineas.map((l) => l.v) });
    const productos = c.lineas.flatMap((l) => aProducto(nodes.find((n) => n?.id === l.v) ?? null, l.c) ?? []);
    if (!productos.length) continue;
    const disponibles = c.lineas.filter((l) => aProducto(nodes.find((n) => n?.id === l.v) ?? null, l.c));
    const urlCarrito = `${SITIO}/?recuperar=${disponibles.map((l) => `${nodes.find((n) => n?.id === l.v)!.product.id.split('/').pop()}x${l.c}`).join('-')}`;
    const segundo = c.paso === 1;
    salidas.push({
      para: c.email, tipo: segundo ? 'carrito-2' : 'carrito-1',
      contenido: (baja) => mailCarrito({ nombre: c.nombre, productos, contado: productos.reduce((a, p) => a + p.contado, 0), urlCarrito, urlBaja: baja, segundo }),
      reservar: () => escribirNota(CARRITO, key, { ...c, paso: segundo ? 2 : 1, ult: Date.now() } satisfies Carrito, digest),
    });
  }
  await borrarNotas(CARRITO, borrar);
  return salidas;
}

// ─── Opinión y "te extrañamos" ───────────────────────────────────────────────

/** Ids con mail mandado; de paso borra las anotaciones viejas. */
async function mandados(tema: string, vence: number): Promise<Set<string>> {
  const notas = await listarNotas<{ t: number }>(tema);
  const viejas = notas.filter((n) => Date.now() - n.valor.t > vence).map((n) => n.key);
  await borrarNotas(tema, viejas);
  return new Set(notas.map((n) => n.key).filter((k) => !viejas.includes(k)));
}

async function opiniones(): Promise<Salida[]> {
  const urlResena = process.env.RESENA_URL;
  if (!urlResena) return [];
  interface Pedido { id: string; name: string; email: string | null; test: boolean; cancelledAt: string | null; displayFinancialStatus: string; customer: { id: string; firstName: string | null } | null; fulfillments: { createdAt: string }[] }
  const ya = await mandados(OPINION, 90 * DIA);
  const { orders } = await admin<{ orders: { nodes: Pedido[] } }>(
    `query($q: String!) { orders(first: 250, reverse: true, query: $q) { nodes { id name email test cancelledAt displayFinancialStatus customer { id firstName } fulfillments(first: 5) { createdAt } } } }`,
    { q: `fulfillment_status:fulfilled created_at:>="${new Date(Date.now() - 60 * DIA).toISOString()}"` });
  return orders.nodes.flatMap((o): Salida[] => {
    const key = o.id.split('/').pop()!;
    const listo = Math.max(0, ...o.fulfillments.map((f) => Date.parse(f.createdAt)));
    const dias = (Date.now() - listo) / DIA;
    if (o.test || o.cancelledAt || o.displayFinancialStatus !== 'PAID' || !emailValido(o.email) || dias < 10 || dias > 25 || ya.has(key)) return [];
    return [{
      para: o.email, clienteId: o.customer?.id, tipo: 'opinion',
      contenido: (baja) => mailOpinion({ nombre: nombreLimpio(o.customer?.firstName), pedido: o.name, urlResena, urlBaja: baja }),
      reservar: () => escribirNota(OPINION, key, { t: Date.now() }, null),
    }];
  });
}

async function extranados(): Promise<Salida[]> {
  interface Cliente { id: string; firstName: string | null; defaultEmailAddress: { emailAddress: string; marketingState: string } | null; lastOrder: { createdAt: string; test: boolean } | null }
  const ya = await mandados(EXTRANAMOS, 180 * DIA);
  const clientes: Cliente[] = [];
  let after: string | null = null;
  do {
    const { customers: r }: { customers: { nodes: Cliente[]; pageInfo: { hasNextPage: boolean; endCursor: string } } } = await admin(
      `query($a: String) { customers(first: 100, after: $a, query: "email_marketing_state:subscribed") { nodes { id firstName defaultEmailAddress { emailAddress marketingState } lastOrder { createdAt test } } pageInfo { hasNextPage endCursor } } }`, { a: after });
    clientes.push(...r.nodes);
    after = r.pageInfo.hasNextPage ? r.pageInfo.endCursor : null;
  } while (after);
  const tocan = clientes.filter((c) => c.lastOrder && !c.lastOrder.test && Date.now() - Date.parse(c.lastOrder.createdAt) > 90 * DIA
    && c.defaultEmailAddress?.marketingState === 'SUBSCRIBED' && emailValido(c.defaultEmailAddress.emailAddress) && !ya.has(c.id.split('/').pop()!));
  if (!tocan.length) return [];
  const { products } = await admin<{ products: { nodes: { variants: { nodes: Variante[] } }[] } }>(
    `{ products(first: 30, query: "status:active", sortKey: UPDATED_AT, reverse: true) { nodes { variants(first: 1) { nodes { ${CAMPOS_VARIANTE} } } } } }`);
  const productos = products.nodes.flatMap((p) => aProducto(p.variants.nodes[0] ?? null, 1) ?? []).filter((p) => p.imagen).slice(0, 3)
    .map(({ cantidad, ...p }) => (cantidad === '1 caja' ? { ...p, cantidad: 'Precio por caja' } : p));
  return tocan.map((c) => ({
    para: c.defaultEmailAddress!.emailAddress, clienteId: c.id, tipo: 'te-extranamos',
    contenido: (baja) => mailExtranamos({ nombre: nombreLimpio(c.firstName), productos, urlBaja: baja }),
    reservar: () => escribirNota(EXTRANAMOS, c.id.split('/').pop()!, { t: Date.now() }, null),
  }));
}

// ─── Envío ───────────────────────────────────────────────────────────────────

export async function enviarPendientes(): Promise<{ enviados: Record<string, number>; errores: number }> {
  // Si la clave de Gmail no anda, se corta acá: nada queda anotado como enviado y mañana se reintenta.
  await probarConexion();
  const bajas = new Set((await listarNotas(BAJA)).map((n) => n.key));
  const enviados: Record<string, number> = {};
  const hoy = new Set<string>(); // un solo mail por persona por día
  let errores = 0;
  for (const buscar of [carritos, opiniones, extranados]) {
    let lista: Salida[] = [];
    try { lista = await buscar(); } catch (e) { errores++; console.error('[correo]', buscar.name, (e as Error).message); }
    for (const s of lista) {
      const clave = hash(s.para);
      if (hoy.size >= MAX_POR_DIA) break;
      if (bajas.has(clave) || hoy.has(clave)) continue;
      try {
        if (!(await s.reservar())) continue; // cambió el carrito o ya lo tomó otra corrida
        hoy.add(clave);
        const baja = urlBaja(s.para, s.clienteId);
        await enviar({ para: s.para, urlBaja: baja, ...s.contenido(baja) });
        enviados[s.tipo] = (enviados[s.tipo] ?? 0) + 1;
      } catch (e) { errores++; console.error('[correo]', s.tipo, (e as Error).message); }
    }
  }
  return { enviados, errores };
}
