// Anotaciones de la app (no hay base de datos): metafields privados de la app en Shopify, un namespace por tema.
// Nadie más que esta app los ve, ni siquiera en el admin.
import { admin } from './shopify.js';

export interface Nota<T> { key: string; valor: T; digest: string }
interface Cruda { key: string; value: string; compareDigest: string }

let app: string | null = null;
const appId = async () =>
  (app ??= (await admin<{ currentAppInstallation: { id: string } }>('{ currentAppInstallation { id } }')).currentAppInstallation.id);
const aNota = <T>(m: Cruda): Nota<T> => ({ key: m.key, valor: JSON.parse(m.value) as T, digest: m.compareDigest });

export async function leerNota<T>(namespace: string, key: string): Promise<Nota<T> | null> {
  const r = await admin<{ currentAppInstallation: { metafield: Cruda | null } }>(
    'query($n: String!, $k: String!) { currentAppInstallation { metafield(namespace: $n, key: $k) { key value compareDigest } } }', { n: namespace, k: key });
  return r.currentAppInstallation.metafield ? aNota<T>(r.currentAppInstallation.metafield) : null;
}

export async function listarNotas<T>(namespace: string): Promise<Nota<T>[]> {
  const lista: Nota<T>[] = [];
  let after: string | null = null;
  do {
    const { currentAppInstallation: { metafields: m } }: { currentAppInstallation: { metafields: { nodes: Cruda[]; pageInfo: { hasNextPage: boolean; endCursor: string } } } } = await admin(
      'query($n: String!, $a: String) { currentAppInstallation { metafields(first: 100, namespace: $n, after: $a) { nodes { key value compareDigest } pageInfo { hasNextPage endCursor } } } }', { n: namespace, a: after });
    lista.push(...m.nodes.map((x) => aNota<T>(x)));
    after = m.pageInfo.hasNextPage ? m.pageInfo.endCursor : null;
  } while (after);
  return lista;
}

/** `digest`: escribe solo si nadie lo cambió (null = solo si no existe). Devuelve false si otro llegó antes. */
export async function escribirNota(namespace: string, key: string, valor: unknown, digest?: string | null): Promise<boolean> {
  const { metafieldsSet: { userErrors: e } } = await admin<{ metafieldsSet: { userErrors: { code: string; message: string }[] } }>(
    'mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { code message } } }',
    { m: [{ ownerId: await appId(), namespace, key, type: 'json', value: JSON.stringify(valor), ...(digest === undefined ? {} : { compareDigest: digest }) }] });
  if (!e.length) return true;
  if (e.every((x) => x.code === 'STALE_OBJECT')) return false;
  throw new Error(`nota: ${e.map((x) => x.message).join('; ')}`);
}

export async function borrarNotas(namespace: string, keys: string[]): Promise<void> {
  const ownerId = await appId();
  for (let i = 0; i < keys.length; i += 25) {
    await admin('mutation($m: [MetafieldIdentifierInput!]!) { metafieldsDelete(metafields: $m) { userErrors { message } } }',
      { m: keys.slice(i, i + 25).map((key) => ({ ownerId, namespace, key })) });
  }
}
