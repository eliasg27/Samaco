// /api/cuenta/favoritos — favoritos del cliente logueado, guardados en su ficha de Shopify (metafield samaco.favoritos).
//  GET  → { ids }
//  POST { agregar?: string[], quitar?: string[] } → { ids }
import { admin, clienteLogueado, respuesta } from '../_lib/shopify.js';

const MAX = 200;
const idsValidos = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length < 100).slice(0, MAX) : [];

async function leer(id: string): Promise<{ ids: string[]; digest: string | null }> {
  const { customer } = await admin<{ customer: { metafield: { value: string; compareDigest: string } | null } | null }>(
    `query($id: ID!) { customer(id: $id) { metafield(namespace: "samaco", key: "favoritos") { value compareDigest } } }`, { id });
  const m = customer?.metafield;
  let ids: string[] = [];
  try { ids = idsValidos(JSON.parse(m?.value ?? '[]')); } catch { /* json inválido */ }
  return { ids, digest: m?.compareDigest ?? null };
}

async function conSesion(request: Request, hacer: (id: string) => Promise<Response>): Promise<Response> {
  try {
    const sesion = await clienteLogueado(request.headers.get('authorization'));
    return sesion ? await hacer(sesion.id) : respuesta(401, { error: 'sin-sesion' });
  } catch (e) {
    console.error('[cuenta/favoritos]', (e as Error).message);
    return respuesta(500, { error: 'error' });
  }
}

export const GET = (request: Request) => conSesion(request, async (id) => respuesta(200, { ids: (await leer(id)).ids }));

export const POST = (request: Request) => conSesion(request, async (id) => {
  const body = await request.json().catch(() => null) as { agregar?: unknown; quitar?: unknown } | null;
  const agregar = idsValidos(body?.agregar);
  const quitar = new Set(idsValidos(body?.quitar));
  // Si se tocan varios corazones seguidos, otro pedido pudo escribir en el medio: se relee y se reintenta.
  for (let intento = 0; intento < 5; intento++) {
    const { ids, digest } = await leer(id);
    const nuevos = [...new Set([...ids, ...agregar])].filter((x) => !quitar.has(x)).slice(-MAX);
    if (nuevos.length === ids.length && nuevos.every((x, i) => x === ids[i])) return respuesta(200, { ids });
    const r = await admin<{ metafieldsSet: { userErrors: { code: string; message: string }[] } }>(
      `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { code message } } }`,
      { m: [{ ownerId: id, namespace: 'samaco', key: 'favoritos', type: 'json', value: JSON.stringify(nuevos), compareDigest: digest }] });
    const errores = r.metafieldsSet.userErrors;
    if (!errores.length) return respuesta(200, { ids: nuevos });
    if (errores.some((e) => e.code !== 'STALE_OBJECT')) throw new Error(errores.map((e) => e.message).join('; '));
  }
  return respuesta(409, { error: 'ocupado' });
});
