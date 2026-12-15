// Pagos que todavía no tienen pedido en Shopify (ej. frenados por el antifraude de Mobbex), para mostrarlos en
// "Mis compras". Se anotan en metafields de la app: un namespace por email (hasheado) y una clave por referencia.
// Solo se guarda cuándo, cuánto y cuántos productos; el estado se le pregunta a Mobbex cada vez.
import { createHash } from 'node:crypto';
import { admin } from './shopify.js';
import { aprobado, consultarPago } from './mobbex.js';
import type { Compra } from '../../src/cuenta/types.js';

const VENCE_MS = 30 * 24 * 3600_000;
const RECHAZADO_MS = 7 * 24 * 3600_000;
const namespace = (email: string) => `rev-${createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 24)}`;

interface Anotado { t: number; total: number; cantidad: number }

async function appId(): Promise<string> {
  return (await admin<{ currentAppInstallation: { id: string } }>('{ currentAppInstallation { id } }')).currentAppInstallation.id;
}

/** Se llama cada vez que se consulta un pago pendiente: compareDigest null hace que solo se escriba la primera. */
export async function anotarPagoEnRevision(email: string, ref: string, total: number, cantidad: number): Promise<void> {
  try {
    const value = JSON.stringify({ t: Date.now(), total, cantidad } satisfies Anotado);
    const r = await admin<{ metafieldsSet: { userErrors: { code: string; message: string }[] } }>(
      `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { code message } } }`,
      { m: [{ ownerId: await appId(), namespace: namespace(email), key: ref, type: 'json', value, compareDigest: null }] });
    const e = r.metafieldsSet.userErrors.filter((x) => x.code !== 'STALE_OBJECT');
    if (e.length) throw new Error(e.map((x) => x.message).join('; '));
  } catch (e) { console.error('[revision] anotar', (e as Error).message); }
}

/** Pagos del cliente sin pedido. `refsConPedido` = los que ya lo tienen: se borran de la lista. */
export async function pagosSinPedido(email: string, refsConPedido: Set<string>): Promise<Compra[]> {
  const ns = namespace(email);
  const r = await admin<{ currentAppInstallation: { id: string; metafields: { nodes: { key: string; value: string }[] } } }>(
    `query($n: String!) { currentAppInstallation { id metafields(first: 20, namespace: $n) { nodes { key value } } } }`, { n: ns });
  const borrar: string[] = [];
  const compras = await Promise.all(r.currentAppInstallation.metafields.nodes.map(async ({ key: ref, value }): Promise<Compra | null> => {
    const a = JSON.parse(value) as Anotado;
    if (refsConPedido.has(ref) || Date.now() - a.t > VENCE_MS) { borrar.push(ref); return null; }
    const pago = await consultarPago(ref).catch(() => null);
    const rechazado = pago ? Number(pago.codigo) >= 400 : false;
    if (rechazado && Date.now() - a.t > RECHAZADO_MS) { borrar.push(ref); return null; }
    const fecha = new Date(a.t).toISOString();
    const compra = {
      id: ref, numero: null, fecha, total: a.total, envio: 0, entrega: '', pasos: [],
      medio: pago ? `${pago.medio} · ${pago.cuotasDescripcion}` : 'Tarjeta',
      productos: [{ titulo: a.cantidad === 1 ? '1 producto' : `${a.cantidad} productos`, cantidad: 1, total: a.total }],
      ...(rechazado
        ? { estado: 'Pago rechazado', tono: 'mal' as const, detalle: 'La compra no se concretó. Podés intentarlo de nuevo con otra tarjeta u otro medio de pago.' }
        : pago && aprobado(pago.codigo)
          ? { estado: 'Pago aprobado', tono: 'ok' as const, detalle: 'Estamos registrando tu pedido. En unos minutos te aparece el número.' }
          : { estado: 'Pago en revisión', tono: 'espera' as const, detalle: 'Estamos verificando tu pago. No hace falta que vuelvas a pagar.' }),
    };
    return { ...compra, novedades: [{ fecha, titulo: compra.estado, detalle: compra.detalle }] };
  }));
  if (borrar.length) {
    await admin(`mutation($m: [MetafieldIdentifierInput!]!) { metafieldsDelete(metafields: $m) { userErrors { message } } }`,
      { m: borrar.map((key) => ({ ownerId: r.currentAppInstallation.id, namespace: ns, key })) })
      .catch((e) => console.error('[revision] borrar', (e as Error).message));
  }
  return compras.filter((c) => c !== null);
}
