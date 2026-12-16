// Compras de un cliente de Shopify, con el estado, los pasos y las novedades explicados para él.
//
// Qué tiene que hacer Samaco en Shopify para que el cliente vea cada paso:
//   "Marcar como pagado"                  → Pago aprobado
//   "Marcar como preparado" (fulfillment) → Listo para retirar (retiro) / En camino (envío)
//   Campo "Entregado al cliente" con fecha → Entregado (en los retiros Shopify no tiene otra forma de marcarlo)
//   Envío marcado como "Entregado"        → Entregado
import { admin } from './shopify.js';
import { pagosSinPedido } from './revision.js';
import type { Compra, Cuenta, Novedad, Paso } from '../../src/cuenta/types.js';

type Dinero = { shopMoney: { amount: string } };
export interface Orden {
  name: string; createdAt: string; cancelledAt: string | null; tags: string[]; paymentGatewayNames: string[];
  displayFinancialStatus: string | null; displayFulfillmentStatus: string;
  currentTotalPriceSet: Dinero; totalPriceSet: Dinero; totalShippingPriceSet: Dinero;
  customAttributes: { key: string; value: string | null }[];
  shippingAddress: { address1: string | null; city: string | null } | null;
  lineItems: { nodes: { title: string; quantity: number; image: { url: string } | null; originalTotalSet: Dinero }[] };
  transactions: { kind: string; status: string; processedAt: string | null }[];
  comprobante?: { value: string } | null;
  entregado?: { value: string } | null;
  postventa?: { value: string } | null;
  refunds: { createdAt: string | null }[];
  fulfillments: { status: string; displayStatus: string | null; createdAt: string; updatedAt: string; deliveredAt: string | null; trackingInfo: { number: string | null; url: string | null }[] }[];
}
const n = (d: Dinero) => Number(d.shopMoney.amount);

type Seguimiento = Pick<Compra, 'estado' | 'detalle' | 'tono' | 'pasos' | 'novedades' | 'terminado'>;

export function seguimientoDe(o: Orden, retiro: boolean, sucursal: string | undefined, efectivo: boolean): Seguimiento {
  const lugar = sucursal ?? 'la sucursal';
  const pago = o.displayFinancialStatus ?? '';
  const pagado = ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(pago);
  const cobro = o.transactions.filter((t) => ['SALE', 'CAPTURE'].includes(t.kind) && t.status === 'SUCCESS' && t.processedAt).at(-1);
  const fechaPago = pagado ? cobro?.processedAt ?? o.createdAt : undefined;
  const despachos = o.fulfillments.filter((f) => f.status === 'SUCCESS');
  const listo = o.displayFulfillmentStatus === 'FULFILLED';
  const fechaListo = despachos.map((f) => f.createdAt).sort().at(-1);
  const recibidos = despachos.filter((f) => f.displayStatus === 'DELIVERED' || f.deliveredAt);
  // El campo es solo un día: se toma el mediodía de Mendoza, y nunca antes de que el pedido estuviera listo.
  const marcado = o.entregado ? [`${o.entregado.value}T15:00:00Z`, fechaListo ?? o.createdAt].sort().at(-1) : undefined;
  const entregado = Boolean(marcado) || (listo && despachos.length > 0 && recibidos.length === despachos.length);
  const fechaEntregado = marcado ?? recibidos.map((f) => f.deliveredAt ?? f.updatedAt).sort().at(-1);

  const novedades: Novedad[] = [{
    fecha: o.createdAt, titulo: 'Recibimos tu pedido',
    detalle: pagado && fechaPago! <= o.createdAt ? 'Tu pago está aprobado. Ya lo estamos preparando.' : efectivo ? `Pagás en efectivo al retirar en ${lugar}.` : 'Cuando acreditemos el pago, lo preparamos.',
  }];
  // Con tarjeta el pedido nace pago: una sola novedad alcanza.
  if (fechaPago && fechaPago > o.createdAt) novedades.push({ fecha: fechaPago, titulo: 'Pago aprobado', detalle: 'Acreditamos el pago de tu compra.' });
  if (o.comprobante) novedades.push({ fecha: o.comprobante.value, titulo: 'Recibimos tu comprobante', detalle: 'Lo estamos revisando. Te avisamos acá cuando acreditemos el pago.' });
  if (listo && fechaListo) novedades.push(retiro
    ? { fecha: fechaListo, titulo: 'Tu pedido está listo para retirar', detalle: `Te esperamos en ${lugar}.` }
    : { fecha: fechaListo, titulo: 'Tu pedido está en camino', detalle: 'Ya salió para tu domicilio.' });
  if (entregado && fechaEntregado) novedades.push({ fecha: fechaEntregado, titulo: 'Pedido entregado', detalle: '¡Gracias por tu compra!' });
  const reembolso = pago === 'REFUNDED' ? o.refunds.at(-1)?.createdAt : undefined;
  if (reembolso) novedades.push({ fecha: reembolso, titulo: 'Te devolvimos el dinero', detalle: 'Reembolsamos el importe de tu compra.' });
  if (o.cancelledAt) novedades.push({ fecha: o.cancelledAt, titulo: 'Pedido cancelado', detalle: 'Si tenés dudas, escribinos por WhatsApp.' });

  if (o.cancelledAt) return { terminado: true, estado: 'Cancelado', tono: 'mal', detalle: 'Este pedido se canceló. Si tenés dudas, escribinos por WhatsApp.', pasos: [], novedades };
  if (pago === 'REFUNDED') return { terminado: true, estado: 'Reembolsado', tono: 'mal', detalle: 'Te devolvimos el importe de esta compra.', pasos: [], novedades };

  const pasos: Paso[] = [
    { titulo: 'Pedido recibido', hecho: true, fecha: o.createdAt },
    // En efectivo se paga al retirar: no es un paso previo.
    ...(efectivo ? [] : [{ titulo: 'Pago aprobado', hecho: pagado || listo || entregado, fecha: fechaPago }]),
    { titulo: retiro ? 'Listo para retirar' : 'En camino', hecho: listo || entregado, fecha: listo ? fechaListo : undefined },
    { titulo: 'Entregado', hecho: entregado, fecha: entregado ? fechaEntregado : undefined },
  ];
  const con = (e: Pick<Compra, 'estado' | 'detalle' | 'tono'>): Seguimiento => ({ ...e, pasos, novedades, terminado: entregado });

  if (entregado) return con({ estado: 'Entregado', tono: 'ok', detalle: retiro ? `Retirado en ${lugar}.` : 'Tu pedido ya fue entregado.' });
  if (listo && retiro) return con({ estado: 'Listo para retirar', tono: 'ok', detalle: `Te esperamos en ${lugar}.${pagado ? ' Ya está pago.' : efectivo ? ' Pagás en efectivo al retirar.' : ''}` });
  if (listo) return con({ estado: 'En camino', tono: 'ok', detalle: 'Tu pedido ya salió para tu domicilio.' });
  if (o.displayFulfillmentStatus === 'PARTIALLY_FULFILLED') return con({ estado: 'Entrega parcial', tono: 'ok', detalle: 'Una parte de tu pedido ya está lista. Seguimos con el resto.' });
  if (pagado) return con({ estado: 'En preparación', tono: 'ok', detalle: retiro ? `Tu pago está aprobado. Te avisamos acá cuando puedas retirarlo en ${lugar}.` : 'Tu pago está aprobado. Te avisamos acá cuando salga.' });
  if (efectivo) return con({ estado: 'En preparación', tono: 'espera', detalle: `Te avisamos acá cuando puedas retirarlo en ${lugar}. Pagás en efectivo al retirar.` });
  if (o.comprobante) return con({ estado: 'Revisando tu pago', tono: 'espera', detalle: 'Recibimos tu comprobante. Te avisamos acá cuando acreditemos el pago.' });
  return con({ estado: 'Esperando tu pago', tono: 'espera', detalle: 'Cuando acreditemos el pago, preparamos tu pedido.' });
}

function aCompra(o: Orden): Compra {
  const a = Object.fromEntries(o.customAttributes.map((x) => [x.key, x.value ?? '']));
  const retiro = (a.entrega ?? '').startsWith('Retiro');
  const sucursal = a.sucursal_retiro || undefined;
  const cuotas = Number(a.mobbex_cuotas);
  return {
    id: o.name.replace('#', ''), numero: o.name, fecha: o.createdAt, ...seguimientoDe(o, retiro, sucursal, o.tags.includes('efectivo')),
    total: n(o.cancelledAt ? o.totalPriceSet : o.currentTotalPriceSet),
    envio: n(o.totalShippingPriceSet),
    medio: (a.medio_pago || o.paymentGatewayNames.join(', ')) + (cuotas > 1 ? ` · ${cuotas} cuotas` : ''),
    entrega: retiro ? `Retiro en ${sucursal ?? 'sucursal'}`
      : a.direccion_entrega ? `Envío a ${a.direccion_entrega}`
      : o.shippingAddress ? `Envío a ${[o.shippingAddress.address1, o.shippingAddress.city].filter(Boolean).join(', ')}` : '',
    productos: o.lineItems.nodes.map((l) => ({ titulo: l.title, cantidad: l.quantity, total: n(l.originalTotalSet), imagen: l.image?.url })),
    ...(o.tags.includes('transferencia') && !o.cancelledAt && o.displayFinancialStatus === 'PENDING'
      ? { instrucciones: (process.env.TRANSFERENCIA_DATOS ?? '').replace(/\\n/g, '\n'), comprobante: o.comprobante ? 'enviado' as const : 'falta' as const } : {}),
    solicitudes: o.postventa ? JSON.parse(o.postventa.value) as string[] : undefined,
    seguimiento: o.fulfillments.flatMap((f) => f.trackingInfo).filter((t) => t.number).map((t) => ({ numero: t.number!, url: t.url ?? undefined })),
  };
}

const MONTO = '{ shopMoney { amount } }';
const ORDENES = `orders(first: 25, reverse: true, sortKey: CREATED_AT) { nodes {
  name createdAt cancelledAt tags paymentGatewayNames displayFinancialStatus displayFulfillmentStatus
  currentTotalPriceSet ${MONTO} totalPriceSet ${MONTO} totalShippingPriceSet ${MONTO}
  customAttributes { key value } shippingAddress { address1 city }
  lineItems(first: 30) { nodes { title quantity image { url(transform: { maxWidth: 120 }) } originalTotalSet ${MONTO} } }
  comprobante: metafield(namespace: "samaco", key: "comprobante_fecha") { value }
  entregado: metafield(namespace: "samaco", key: "entregado") { value }
  postventa: metafield(namespace: "samaco", key: "postventa") { value }
  transactions(first: 10) { kind status processedAt } refunds(first: 5) { createdAt }
  fulfillments(first: 5) { status displayStatus createdAt updatedAt deliveredAt trackingInfo { number url } }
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
