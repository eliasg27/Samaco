// Ventas en Google Analytics desde el servidor (Measurement Protocol). La página de gracias solo manda `pedido_pendiente`;
// `purchase` sale cuando el pedido está pagado en Shopify (aviso orders/paid) y `refund` cuando se devuelve plata.
//
// La visita (client_id y session_id de Analytics) se guarda al crear el pedido en un metafield privado de la app: no la ven
// ni el admin ni otras apps (tampoco el connector de PalJet). Sin visita no se manda nada: esos datos no se inventan.
//
// Variable: GA4_API_SECRET (Analytics → Flujos de datos → Samaco E-commerce Web → Secretos de la API). Solo servidor.
import { sinCaja } from '../../src/lib/caja.js';
import { admin } from './shopify.js';
import { borrarNotas, escribirNota, leerNota, listarNotas } from './notas.js';

const GA4 = 'G-VT16FTSM20';
/** Anotaciones de lo ya enviado: Shopify puede repetir los avisos. */
const ENVIADOS = 'ga4_enviados';
/** Si un envío se cortó por la mitad, pasado este tiempo se puede reintentar. */
const VENCE_MS = 2 * 60_000;
const GUARDAR_MS = 365 * 24 * 3600_000;

export interface Visita { client_id: string; session_id?: string }

/** Lo manda el navegador: solo se acepta con la forma que usa Analytics. */
export function visitaValida(v: unknown): Visita | undefined {
  const { client_id: c, session_id: s } = (v ?? {}) as Partial<Record<keyof Visita, unknown>>;
  if (typeof c !== 'string' || !/^\d{1,20}\.\d{1,20}$/.test(c)) return undefined;
  return { client_id: c, ...(typeof s === 'string' && /^\d{1,20}$/.test(s) ? { session_id: s } : {}) };
}

/** Para `orderCreate`: se guarda en el mismo momento en que se crea el pedido, que después no se toca. */
export const metafieldVisita = (visita: Visita | undefined, medio: string) => (visita
  ? { metafields: [{ namespace: '$app:ga4', key: 'visita', type: 'json', value: JSON.stringify({ ...visita, medio }) }] }
  : {});

interface Pedido {
  id: string; name: string; test: boolean; displayFinancialStatus: string;
  visita: { value: string } | null;
  totalShippingPriceSet: { shopMoney: { amount: string } };
  lineItems: { nodes: Linea[] };
}
interface Linea {
  id: string; title: string; sku: string | null; vendor: string | null; quantity: number;
  originalUnitPriceSet?: { shopMoney: { amount: string } };
  discountedUnitPriceAfterAllDiscountsSet: { shopMoney: { amount: string } };
  product: { productType: string } | null;
}

const redondear = (n: number) => Math.round(n * 100) / 100;
/** El interés de las cuotas va como un renglón más del pedido, pero no es un producto. */
const esProducto = (l: Linea) => l.product || !l.title.startsWith('Financiación ');
const item = (l: Linea, quantity = l.quantity) => ({
  item_id: l.sku || l.id.split('/').pop()!, item_name: sinCaja(l.title), item_brand: l.vendor ?? '', item_category: l.product?.productType ?? '',
  price: redondear(Number(l.discountedUnitPriceAfterAllDiscountsSet.shopMoney.amount)), quantity,
});
const valorDe = (items: ReturnType<typeof item>[]) => redondear(items.reduce((a, i) => a + i.price * i.quantity, 0));

async function leerPedido(id: string): Promise<Pedido | null> {
  const { order } = await admin<{ order: Pedido | null }>(`query($id: ID!) { order(id: $id) {
    id name test displayFinancialStatus
    visita: metafield(namespace: "$app:ga4", key: "visita") { value }
    totalShippingPriceSet { shopMoney { amount } }
    lineItems(first: 50) { nodes { id title sku vendor quantity originalUnitPriceSet { shopMoney { amount } } discountedUnitPriceAfterAllDiscountsSet { shopMoney { amount } } product { productType } } }
  } }`, { id });
  return order;
}

export function eventoVenta(p: Pick<Pedido, 'name' | 'totalShippingPriceSet' | 'lineItems'>, medio: string) {
  const items = p.lineItems.nodes.filter(esProducto).map((l) => item(l));
  // Cupón + cuotas con interés: Shopify reparte el descuento también en el renglón "Financiación". Esa parte es de los productos.
  const enInteres = p.lineItems.nodes.filter((l) => !esProducto(l) && l.originalUnitPriceSet)
    .reduce((a, l) => a + (Number(l.originalUnitPriceSet!.shopMoney.amount) - Number(l.discountedUnitPriceAfterAllDiscountsSet.shopMoney.amount)) * l.quantity, 0);
  const bruto = valorDe(items);
  if (enInteres > 0 && bruto > 0) for (const i of items) i.price = redondear(i.price * (1 - enInteres / bruto));
  return { name: 'purchase', params: {
    transaction_id: p.name, currency: 'ARS', value: valorDe(items),
    shipping: redondear(Number(p.totalShippingPriceSet.shopMoney.amount)), payment_type: medio, items,
  } };
}

export const cuerpoGA = ({ client_id, session_id }: Visita, evento: { name: string; params: Record<string, unknown> }) => ({
  client_id,
  events: [{ name: evento.name, params: { ...(session_id ? { session_id } : {}), engagement_time_msec: 1, ...evento.params } }],
});

async function mandar(visita: Visita, evento: Parameters<typeof cuerpoGA>[1]) {
  const secreto = process.env.GA4_API_SECRET;
  if (!secreto) throw new Error('falta GA4_API_SECRET');
  // Ojo: Google contesta bien aunque el evento o el secreto estén mal. Los errores de armado se ven en /debug/mp/collect.
  const res = await fetch(`https://www.google-analytics.com/mp/collect?measurement_id=${GA4}&api_secret=${encodeURIComponent(secreto)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpoGA(visita, evento)),
  });
  if (!res.ok) throw new Error(`Google respondió ${res.status}`);
}

interface Envio { t: number; enviado?: true }
/** ocupado = otro proceso lo está mandando: hay que volver a intentar para confirmar que salió. */
export type Resultado = 'enviado' | 'ya-enviado' | 'ocupado' | 'no-corresponde';

async function unaVez(clave: string, accion: () => Promise<void>): Promise<Resultado> {
  const previo = await leerNota<Envio>(ENVIADOS, clave);
  if (previo?.valor.enviado) return 'ya-enviado';
  if (previo && Date.now() - previo.valor.t < VENCE_MS) return 'ocupado';
  if (!await escribirNota(ENVIADOS, clave, { t: Date.now() }, previo?.digest ?? null)) return 'ocupado';
  try { await accion(); } catch (e) {
    await borrarNotas(ENVIADOS, [clave]).catch(() => {});
    throw e;
  }
  await escribirNota(ENVIADOS, clave, { t: Date.now(), enviado: true }).catch((e) => console.error('[ga4] nota', (e as Error).message));
  return 'enviado';
}

const numero = (gid: string) => gid.split('/').pop()!;

/** Manda la venta si el pedido está pagado, una sola vez. Se relee en Shopify: no se confía en el aviso. */
export async function medirVenta(orderId: string): Promise<Resultado> {
  const p = await leerPedido(orderId);
  if (!p?.visita || p.test || p.displayFinancialStatus !== 'PAID') return 'no-corresponde';
  const { medio, ...visita } = JSON.parse(p.visita.value) as Visita & { medio: string };
  const r = await unaVez(`venta-${numero(p.id)}`, () => mandar(visita, eventoVenta(p, medio)));
  if (r === 'enviado') {
    console.log('[ga4] venta', p.name, medio);
    await limpiar();
  }
  return r;
}

/** Cuerpo del aviso refunds/create (solo lo que se usa). */
export interface AvisoReembolso {
  id: number; order_id: number;
  refund_line_items?: { quantity: number; subtotal: number | string; line_item_id: number }[];
  transactions?: { kind: string; status: string; amount: string }[];
}

export function eventoReembolso(p: Pick<Pedido, 'name' | 'lineItems'>, r: AvisoReembolso) {
  const plata = (r.transactions ?? []).filter((t) => t.kind === 'refund' && t.status === 'success').reduce((a, t) => a + Number(t.amount), 0);
  // Cancelar un pedido sin pagar también genera un "reembolso", pero sin plata: no hay nada que restar.
  if (!(plata > 0)) return null;
  const devueltos = (r.refund_line_items ?? []).flatMap((d) => {
    const l = p.lineItems.nodes.find((n) => numero(n.id) === String(d.line_item_id));
    return l && esProducto(l) ? [{ item: item(l, d.quantity), subtotal: Number(d.subtotal) }] : [];
  });
  // La venta se contó sin el envío: tampoco se resta. Si devolvieron un monto suelto, se resta ese monto.
  const productos = devueltos.reduce((a, d) => a + d.subtotal, 0);
  return { name: 'refund', params: {
    transaction_id: p.name, currency: 'ARS', value: redondear(productos ? Math.min(productos, plata) : plata),
    ...(devueltos.length ? { items: devueltos.map((d) => d.item) } : {}),
  } };
}

/** Resta de Analytics lo devuelto, solo si esa venta se había contado. */
export async function medirReembolso(aviso: AvisoReembolso): Promise<Resultado> {
  if (!(await leerNota<Envio>(ENVIADOS, `venta-${aviso.order_id}`))?.valor.enviado) return 'no-corresponde';
  const p = await leerPedido(`gid://shopify/Order/${aviso.order_id}`);
  const evento = p && eventoReembolso(p, aviso);
  if (!p?.visita || !evento) return 'no-corresponde';
  const { medio, ...visita } = JSON.parse(p.visita.value) as Visita & { medio: string };
  const r = await unaVez(`reembolso-${aviso.id}`, () => mandar(visita, evento));
  if (r === 'enviado') console.log('[ga4] reembolso', p.name, medio);
  return r;
}

/** Que no se acumulen para siempre. Si falla no importa: se reintenta en la próxima venta. */
async function limpiar() {
  try {
    const viejas = (await listarNotas<Envio>(ENVIADOS)).filter((n) => Date.now() - n.valor.t > GUARDAR_MS);
    if (viejas.length) await borrarNotas(ENVIADOS, viejas.map((n) => n.key));
  } catch (e) { console.error('[ga4] limpieza', (e as Error).message); }
}
