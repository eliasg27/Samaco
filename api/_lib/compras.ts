// Compras de un cliente de Shopify, con el estado explicado para él.
import { admin } from './shopify.js';
import { pagosSinPedido } from './revision.js';
import type { Compra, Cuenta } from '../../src/cuenta/types.js';

type Dinero = { shopMoney: { amount: string } };
interface Orden {
  name: string; createdAt: string; cancelledAt: string | null; tags: string[]; paymentGatewayNames: string[];
  displayFinancialStatus: string | null; displayFulfillmentStatus: string;
  currentTotalPriceSet: Dinero; totalPriceSet: Dinero; totalShippingPriceSet: Dinero;
  customAttributes: { key: string; value: string | null }[];
  shippingAddress: { address1: string | null; city: string | null } | null;
  lineItems: { nodes: { title: string; quantity: number; image: { url: string } | null; originalTotalSet: Dinero }[] };
  fulfillments: { displayStatus: string | null; trackingInfo: { number: string | null; url: string | null }[] }[];
}
const n = (d: Dinero) => Number(d.shopMoney.amount);

type Estado = Pick<Compra, 'estado' | 'detalle' | 'tono'>;

function estadoDe(o: Orden, retiro: boolean, sucursal: string | undefined, efectivo: boolean): Estado {
  const pago = o.displayFinancialStatus ?? '';
  if (o.cancelledAt) return { estado: 'Cancelado', tono: 'mal', detalle: 'Este pedido se canceló. Si tenés dudas, escribinos por WhatsApp.' };
  if (pago === 'REFUNDED') return { estado: 'Reembolsado', tono: 'mal', detalle: 'Te devolvimos el importe de esta compra.' };
  if (o.displayFulfillmentStatus === 'FULFILLED') {
    if (retiro) return { estado: 'Entregado', tono: 'ok', detalle: `Retirado en ${sucursal ?? 'sucursal'}.` };
    return o.fulfillments.some((f) => f.displayStatus === 'DELIVERED')
      ? { estado: 'Entregado', tono: 'ok', detalle: 'Tu pedido ya fue entregado.' }
      : { estado: 'Enviado', tono: 'ok', detalle: 'Tu pedido ya salió.' };
  }
  if (pago === 'PENDING' || pago === 'AUTHORIZED') {
    return efectivo
      ? { estado: 'Reservado', tono: 'espera', detalle: `Pagás en efectivo al retirar en ${sucursal ?? 'la sucursal'}.` }
      : { estado: 'Esperando tu pago', tono: 'espera', detalle: 'Cuando acreditemos el pago, preparamos tu pedido.' };
  }
  if (o.displayFulfillmentStatus === 'PARTIALLY_FULFILLED') return { estado: 'Entrega parcial', tono: 'ok', detalle: 'Ya entregamos una parte de tu pedido.' };
  return { estado: 'Pago aprobado', tono: 'ok', detalle: retiro ? `Estamos preparando tu pedido para retirar en ${sucursal ?? 'sucursal'}.` : 'Estamos preparando tu pedido.' };
}

function aCompra(o: Orden): Compra {
  const a = Object.fromEntries(o.customAttributes.map((x) => [x.key, x.value ?? '']));
  const retiro = (a.entrega ?? '').startsWith('Retiro');
  const sucursal = a.sucursal_retiro || undefined;
  const cuotas = Number(a.mobbex_cuotas);
  return {
    numero: o.name, fecha: o.createdAt, ...estadoDe(o, retiro, sucursal, o.tags.includes('efectivo')),
    total: n(o.cancelledAt ? o.totalPriceSet : o.currentTotalPriceSet),
    envio: n(o.totalShippingPriceSet),
    medio: (a.medio_pago || o.paymentGatewayNames.join(', ')) + (cuotas > 1 ? ` · ${cuotas} cuotas` : ''),
    entrega: retiro ? `Retiro en ${sucursal ?? 'sucursal'}`
      : a.direccion_entrega ? `Envío a ${a.direccion_entrega}`
      : o.shippingAddress ? `Envío a ${[o.shippingAddress.address1, o.shippingAddress.city].filter(Boolean).join(', ')}` : '',
    productos: o.lineItems.nodes.map((l) => ({ titulo: l.title, cantidad: l.quantity, total: n(l.originalTotalSet), imagen: l.image?.url })),
    ...(o.tags.includes('transferencia') && !o.cancelledAt && o.displayFinancialStatus === 'PENDING'
      ? { instrucciones: (process.env.TRANSFERENCIA_DATOS ?? '').replace(/\\n/g, '\n') } : {}),
    seguimiento: o.fulfillments.flatMap((f) => f.trackingInfo).filter((t) => t.number).map((t) => ({ numero: t.number!, url: t.url ?? undefined })),
  };
}

const MONTO = '{ shopMoney { amount } }';
const ORDENES = `orders(first: 25, reverse: true, sortKey: CREATED_AT) { nodes {
  name createdAt cancelledAt tags paymentGatewayNames displayFinancialStatus displayFulfillmentStatus
  currentTotalPriceSet ${MONTO} totalPriceSet ${MONTO} totalShippingPriceSet ${MONTO}
  customAttributes { key value } shippingAddress { address1 city }
  lineItems(first: 30) { nodes { title quantity image { url(transform: { maxWidth: 120 }) } originalTotalSet ${MONTO} } }
  fulfillments(first: 5) { displayStatus trackingInfo { number url } }
} }`;

/** `soloDatos` = sin las compras (para completar el formulario de pago). null si el cliente no existe. */
export async function cuentaDe(id: string, email: string, soloDatos = false): Promise<Cuenta | null> {
  const { customer: c } = await admin<{ customer: {
    firstName: string | null; lastName: string | null; defaultPhoneNumber: { phoneNumber: string } | null; orders?: { nodes: Orden[] };
  } | null }>(
    `query($id: ID!) { customer(id: $id) { firstName lastName defaultPhoneNumber { phoneNumber } ${soloDatos ? '' : ORDENES} } }`, { id });
  if (!c) return null;
  const ordenes = c.orders?.nodes ?? [];
  const refs = new Set(ordenes.flatMap((o) => o.tags).filter((t) => t.startsWith('mbx-')).map((t) => t.slice(4)));
  const sinPedido = soloDatos || !email ? [] : await pagosSinPedido(email, refs);
  return {
    email, nombre: c.firstName ?? '', apellido: c.lastName ?? '', telefono: c.defaultPhoneNumber?.phoneNumber ?? '',
    compras: [...sinPedido, ...ordenes.map(aCompra)].sort((a, b) => b.fecha.localeCompare(a.fecha)),
  };
}
