// Candado para crear cada pedido una sola vez. El webhook de Mobbex y la página de vuelta pueden llegar al mismo tiempo,
// y buscar el pedido por tag no alcanza: Shopify tarda unos segundos en indexarlo. Se usa un metafield de la app escrito
// con compareDigest: null ("solo si no existe"), que Shopify resuelve de forma atómica: de varios intentos gana uno.
import { admin } from './shopify.js';

const NAMESPACE = 'checkout';
/** Si quien tenía el candado se cayó a mitad de camino, pasado este tiempo otro lo puede tomar. */
const VENCE_MS = 2 * 60_000;
/** Después de esto el pedido ya se encuentra por tag y el candado se borra. */
const LIMPIAR_MS = 7 * 24 * 3600_000;

interface Valor { t: number; pedido?: string }
interface Metafield { key: string; value: string; compareDigest: string }

let app: string | null = null;
async function ownerId(): Promise<string> {
  app ??= (await admin<{ currentAppInstallation: { id: string } }>('{ currentAppInstallation { id } }')).currentAppInstallation.id;
  return app;
}

async function leer(key: string): Promise<{ valor: Valor; digest: string } | null> {
  const r = await admin<{ currentAppInstallation: { metafield: Metafield | null } }>(
    `query($n: String!, $k: String!) { currentAppInstallation { metafield(namespace: $n, key: $k) { key value compareDigest } } }`, { n: NAMESPACE, k: key });
  const m = r.currentAppInstallation.metafield;
  return m ? { valor: JSON.parse(m.value) as Valor, digest: m.compareDigest } : null;
}

/** Escribe solo si el valor actual es el esperado (null = no existe). false = otro llegó antes. */
async function escribir(key: string, valor: Valor, digest?: string | null): Promise<boolean> {
  const r = await admin<{ metafieldsSet: { userErrors: { code: string; message: string }[] } }>(
    `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { code message } } }`,
    { m: [{ ownerId: await ownerId(), namespace: NAMESPACE, key, type: 'json', value: JSON.stringify(valor), ...(digest === undefined ? {} : { compareDigest: digest }) }] });
  const errores = r.metafieldsSet.userErrors;
  if (!errores.length) return true;
  if (errores.every((e) => e.code === 'STALE_OBJECT')) return false;
  throw new Error(`candado: ${errores.map((e) => e.message).join('; ')}`);
}

async function borrar(keys: string[]) {
  if (!keys.length) return;
  const id = await ownerId();
  await admin(`mutation($m: [MetafieldIdentifierInput!]!) { metafieldsDelete(metafields: $m) { userErrors { message } } }`,
    { m: keys.map((key) => ({ ownerId: id, namespace: NAMESPACE, key })) });
}

/** Borra candados viejos para que no se acumulen. Si falla no importa: se reintenta en el próximo pedido. */
async function limpiar() {
  try {
    const r = await admin<{ currentAppInstallation: { metafields: { nodes: Metafield[] } } }>(
      `query($n: String!) { currentAppInstallation { metafields(first: 50, namespace: $n) { nodes { key value } } } }`, { n: NAMESPACE });
    await borrar(r.currentAppInstallation.metafields.nodes
      .filter((m) => Date.now() - (JSON.parse(m.value) as Valor).t > LIMPIAR_MS).map((m) => m.key));
  } catch (e) { console.error('[candado] limpieza', (e as Error).message); }
}

/** El pedido existe o puede existir: no se suelta el candado, para no crear otro. */
export class ResultadoIncierto extends Error {}

/**
 * Corre `crear` una sola vez por `ref`. Devuelve el nombre del pedido y si se creó ahora, o null si otro
 * proceso lo está creando y todavía no terminó (hay que volver a consultar).
 * `buscar` encuentra el pedido si ya existe en Shopify.
 */
export async function unaSolaVez(
  ref: string, buscar: () => Promise<string | null>, crear: () => Promise<string>,
): Promise<{ pedido: string; nuevo: boolean } | null> {
  for (let intento = 0; intento < 8; intento++) {
    const previo = await leer(ref);
    if (previo?.valor.pedido) return { pedido: previo.valor.pedido, nuevo: false };
    const vencido = previo && Date.now() - previo.valor.t > VENCE_MS;
    if (!previo || vencido) {
      const existente = await buscar();
      if (existente) return { pedido: existente, nuevo: false };
      if (await escribir(ref, { t: Date.now() }, previo?.digest ?? null)) {
        let pedido: string;
        try { pedido = await crear(); } catch (e) {
          // Shopify dijo que no: se suelta para poder reintentar. Si no se sabe (corte de red), vence solo.
          if (!(e instanceof ResultadoIncierto)) await borrar([ref]).catch(() => {});
          throw e;
        }
        // El pedido ya está creado: si falla esta escritura, no hay que informar error.
        await escribir(ref, { t: Date.now(), pedido }).catch((e) => console.error('[candado]', (e as Error).message));
        await limpiar();
        return { pedido, nuevo: true };
      }
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return null;
}
