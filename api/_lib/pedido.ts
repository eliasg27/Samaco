// Crea en Shopify el pedido ya pagado en Mobbex. Lo usan el webhook y la página de vuelta (los dos pueden llegar,
// en cualquier orden, más de una vez): por eso se crea con candado (ver candado.ts) y se marca con el tag `mbx-<referencia>`.
import { admin } from './shopify.js';
import { ResultadoIncierto, unaSolaVez } from './candado.js';
import { calleYNumero, codigoProvincia, direccionEnTexto, kmDeEntrega, localidadCompleta, type Direccion, type MedioCheckout, type OpcionEnvio } from '../../src/lib/entrega.js';
import { sucursalPorId } from '../../src/lib/sucursales.js';
import { anotarPagoEnRevision } from './revision.js';
import { medirVenta, metafieldVisita, type Visita } from './analytics.js';
import { usarCupon } from './cupones.js';
import { revisarVendidos } from './stock.js';
import { aprobado, consultarPago, modoTest, type PagoMobbex } from './mobbex.js';

export interface PedidoPendiente {
  /** Referencia enviada a Mobbex (única por intento de pago). */
  ref: string;
  /** m2 = m² por caja: en esos productos la cantidad son cajas y el precio es el de la caja. */
  lineas: { variantId: string; cantidad: number; precio: number; m2?: number }[];
  cliente: { nombre: string; apellido: string; email: string; telefono: string; dni: string };
  /** Atributos de facturación (los mismos del carrito: tipo_factura, dni/cuit, razón social…). */
  atributos: { key: string; value: string }[];
  medio: MedioCheckout;
  entrega: Entrega;
  /** Para que la venta quede asociada a la visita en Analytics (analytics.ts). */
  visita?: Visita;
  /** monto = pesos descontados de los productos. */
  cupon?: { codigo: string; monto: number };
}

export type Entrega =
  /** sucursal = id de src/lib/sucursales.ts */
  | { tipo: 'retiro'; sucursal: string }
  | { tipo: 'envio'; direccion: Direccion; opcion: OpcionEnvio };

export type ResultadoPedido =
  | { estado: 'creado' | 'existente'; pedido: string; pago: PagoMobbex }
  /** procesando = pago aprobado, otro proceso está creando el pedido. */
  | { estado: 'pendiente' | 'procesando' | 'rechazado'; pago: PagoMobbex | null };

const err = (e: { message: string }[]) => e.map((x) => x.message).join('; ');

async function buscarPorTag(tag: string): Promise<string | null> {
  const r = await admin<{ orders: { nodes: { name: string }[] } }>(
    `query($q: String!) { orders(first: 1, query: $q) { nodes { name } } }`, { q: `tag:'${tag}'` });
  return r.orders.nodes[0]?.name ?? null;
}

/**
 * Manda el pedido a Shopify descontando stock. Shopify lo rechaza si no hay ("Unable to reserve inventory").
 * Con `yaPagado` no se puede perder: se crea igual, con stock negativo y el tag `sin-stock` para que Samaco lo resuelva.
 * Si Shopify no acepta el teléfono (o el email, ya pagado), va sin ese campo: los dos quedan en los atributos del pedido.
 */
async function ordenar(entrada: Record<string, unknown> & { tags: string[] }, yaPagado: boolean, creado?: (id: string) => void): Promise<string> {
  let order = entrada;
  const enviar = async (o: typeof entrada, inventoryBehaviour: string) => {
    try {
      const { orderCreate } = await admin<{ orderCreate: { order: { id: string; name: string } | null; userErrors: { message: string }[] } }>(
        `mutation($order: OrderCreateOrderInput!, $options: OrderCreateOptionsInput) {
           orderCreate(order: $order, options: $options) { order { id name } userErrors { message } }
         }`, { order: o, options: { inventoryBehaviour, sendReceipt: true } });
      return orderCreate;
    } catch (e) { throw new ResultadoIncierto((e as Error).message); }
  };
  let r = await enviar(order, 'DECREMENT_OBEYING_POLICY');
  if (!r.order && order.metafields && r.userErrors.some((e) => /metafield/i.test(e.message))) {
    // La visita de Analytics nunca puede frenar una venta.
    console.error('[pedido] sin visita:', err(r.userErrors));
    order = { ...order, metafields: undefined };
    r = await enviar(order, 'DECREMENT_OBEYING_POLICY');
  }
  if (!r.order && r.userErrors.some((e) => /phone/i.test(e.message))) {
    order = { ...order, phone: undefined };
    r = await enviar(order, 'DECREMENT_OBEYING_POLICY');
  }
  if (!r.order && yaPagado && r.userErrors.some((e) => /email|customer/i.test(e.message))) {
    order = { ...order, email: undefined, phone: undefined, customer: undefined, tags: [...order.tags, 'revisar-contacto'] };
    r = await enviar(order, 'DECREMENT_OBEYING_POLICY');
  }
  if (!r.order && r.userErrors.some((e) => /inventory/i.test(e.message))) {
    if (!yaPagado) throw new SinStock();
    r = await enviar({ ...order, tags: [...order.tags, 'sin-stock'] }, 'DECREMENT_IGNORING_POLICY');
  }
  if (!r.order && yaPagado && r.userErrors.some((e) => /address|province|zip|city/i.test(e.message))) {
    order = { ...order, shippingAddress: undefined, tags: [...order.tags, 'revisar-contacto'] };
    r = await enviar(order, 'DECREMENT_OBEYING_POLICY');
  }
  if (!r.order && yaPagado) {
    // Último recurso (p. ej. el producto pasó a borrador o se borró mientras pagaba): los productos van como texto.
    console.error('[pedido] sin variantes:', err(r.userErrors));
    order = { ...order, lineItems: await lineasComoTexto(order.lineItems as Linea[]), tags: [...order.tags, 'revisar-productos'] };
    r = await enviar(order, 'BYPASS');
  }
  if (!r.order) throw new Error(`orderCreate: ${err(r.userErrors) || 'sin pedido'}`);
  if (r.userErrors.length) console.error('[pedido]', r.order.name, err(r.userErrors));
  creado?.(r.order.id);
  return r.order.name;
}

interface Linea { variantId?: string; [campo: string]: unknown }
async function lineasComoTexto(lineas: Linea[]) {
  const ids = lineas.flatMap((l) => (l.variantId ? [l.variantId] : []));
  const { nodes } = await admin<{ nodes: ({ id?: string; sku?: string; product?: { title: string } } | null)[] }>(
    'query($ids: [ID!]!) { nodes(ids: $ids) { ... on ProductVariant { id sku product { title } } } }', { ids }).catch(() => ({ nodes: [] }));
  return lineas.map(({ variantId, ...l }) => {
    if (!variantId) return l;
    const v = nodes.find((n) => n?.id === variantId);
    return { ...l, title: v?.product?.title ?? `Producto ${variantId.split('/').pop()}`, ...(v?.sku ? { sku: v.sku } : {}) };
  });
}

/** No hay stock y el cliente todavía no pagó. */
export class SinStock extends Error {}

/** En los cerámicos, el renglón del pedido aclara cajas y m² (PalJet los maneja por m²). */
const detalleCajas = (l: PedidoPendiente['lineas'][number]) => (l.m2 ? { properties: [
  { name: 'Cajas', value: String(l.cantidad) },
  { name: 'm2_por_caja', value: String(l.m2) },
  { name: 'm2_total', value: (l.cantidad * l.m2).toFixed(2) },
] } : {});

const tagCupon = (p: PedidoPendiente) => (p.cupon ? [`cupon-${p.cupon.codigo}`] : []);

const atributosEntrega = (p: PedidoPendiente) => [
  ...(p.cupon ? [{ key: 'cupon', value: p.cupon.codigo }] : []),
  { key: 'contacto', value: `${p.cliente.nombre} ${p.cliente.apellido}` },
  { key: 'email', value: p.cliente.email },
  { key: 'telefono', value: p.cliente.telefono },
  ...(p.entrega.tipo === 'retiro'
    ? [
        { key: 'entrega', value: 'Retiro en sucursal' },
        { key: 'sucursal_retiro', value: sucursalPorId(p.entrega.sucursal)?.name ?? p.entrega.sucursal },
      ]
    : [
        { key: 'entrega', value: p.entrega.opcion.titulo },
        { key: 'direccion_entrega', value: direccionEnTexto(p.entrega.direccion) },
        ...(p.entrega.direccion.departamento ? [{ key: 'departamento_entrega', value: p.entrega.direccion.departamento }] : []),
        ...(kmDeEntrega(p.entrega.direccion) !== undefined ? [{ key: 'distancia_km', value: String(kmDeEntrega(p.entrega.direccion)) }] : []),
      ]),
];

/** Dirección y costo de envío como los espera Shopify. Nada si retira en sucursal. */
function camposEnvio(p: PedidoPendiente) {
  if (p.entrega.tipo !== 'envio') return {};
  const { direccion: d, opcion } = p.entrega;
  return {
    shippingAddress: {
      firstName: p.cliente.nombre, lastName: p.cliente.apellido, address1: calleYNumero(d), address2: d.detalle.trim() || undefined,
      city: localidadCompleta(d), provinceCode: codigoProvincia(d.provincia), countryCode: 'AR', zip: d.codigoPostal.trim().toUpperCase(),
    },
    shippingLines: [{ title: opcion.titulo, code: opcion.codigo, priceSet: { shopMoney: { amount: opcion.costo.toFixed(2), currencyCode: 'ARS' } } }],
  };
}
const costoEnvio = (p: PedidoPendiente) => (p.entrega.tipo === 'envio' ? p.entrega.opcion.costo : 0);

export async function crearPedidoSiPagado(p: PedidoPendiente): Promise<ResultadoPedido> {
  const pago = await consultarPago(p.ref);
  if (!pago) return { estado: 'pendiente', pago: null };
  if (!aprobado(pago.codigo)) {
    if (Number(pago.codigo) >= 400) return { estado: 'rechazado', pago };
    // En revisión: se anota para que el cliente lo vea en "Mis compras" aunque todavía no haya pedido.
    await anotarPagoEnRevision(p.cliente.email, p.ref, pago.total, p.lineas.reduce((a, l) => a + l.cantidad, 0));
    return { estado: 'pendiente', pago };
  }

  return crearOrden(p, pago);
}

/** Crea el pedido en Shopify para un pago aprobado, una sola vez por referencia. En modo prueba sale marcado como test. */
export async function crearOrden(p: PedidoPendiente, pago: PagoMobbex): Promise<ResultadoPedido> {
  const tag = `mbx-${p.ref}`;
  let id = '';
  const r = await unaSolaVez(p.ref, () => buscarPorTag(tag), async () => {
    const orden = ordenPagada(p, pago, tag);
    // Ya pagó: el pedido se crea siempre. Si el cupón estaba usado, queda marcado para que Samaco lo vea.
    if (p.cupon && !await usarCupon(p.cupon.codigo, p.cliente, p.ref).catch((e) => { console.error('[cupon]', (e as Error).message); return true; })) orden.tags.push('cupon-repetido');
    return ordenar(orden, true, (x) => { id = x; });
  });
  if (r?.nuevo) {
    await revisarVendidos(p.lineas.map((l) => l.variantId));
    // Entra ya pagado: se mide acá y, si falla o Shopify también avisa (orders/paid), no se duplica.
    if (id) await medirVenta(id).catch((e) => console.error('[ga4]', (e as Error).message));
  }
  return r ? { estado: r.nuevo ? 'creado' : 'existente', pedido: r.pedido, pago } : { estado: 'procesando', pago };
}

function ordenPagada(p: PedidoPendiente, pago: PagoMobbex, tag: string) {
  const subtotal = p.lineas.reduce((a, l) => a + l.precio * l.cantidad, 0) - (p.cupon?.monto ?? 0) + costoEnvio(p);
  // Lo que cobró Mobbex puede ser menor (descuento por 1 pago) o mayor (interés de cuotas) que productos (con el cupón) + envío.
  const diferencia = Math.round((pago.total - subtotal) * 100) / 100;
  const money = (n: number) => ({ shopMoney: { amount: n.toFixed(2), currencyCode: 'ARS' } });

  // Shopify acepta un solo descuento por pedido: el cupón y el del plan van sumados, con los dos nombres.
  const descuentoPlan = diferencia < -0.009 ? -diferencia : 0;
  const descuento = (p.cupon?.monto ?? 0) + descuentoPlan;
  const nombreDescuento = [p.cupon?.codigo, descuentoPlan ? `Descuento ${pago.cuotasDescripcion || 'Mobbex'}` : ''].filter(Boolean).join(' + ');

  const lineItems = [
    ...p.lineas.map((l) => ({ variantId: l.variantId, quantity: l.cantidad, priceSet: money(l.precio), ...detalleCajas(l) })),
    ...(diferencia > 0.009
      ? [{ title: `Financiación ${pago.cuotasDescripcion || `${pago.cuotas} cuotas`}`, quantity: 1, priceSet: money(diferencia), requiresShipping: false, taxable: false }]
      : []),
  ];

  return {
    email: p.cliente.email,
    phone: p.cliente.telefono || undefined,
    currency: 'ARS',
    taxesIncluded: true,
    financialStatus: 'PAID',
    test: modoTest(),
    sourceName: 'checkout-propio',
    sourceIdentifier: p.ref,
    tags: [tag, 'checkout-propio', 'mobbex', ...tagCupon(p)],
    note: `Mobbex ${pago.idOperacion} · ${pago.medio} · ${pago.cuotasDescripcion || `${pago.cuotas} cuota(s)`} · cobrado $${pago.total}`,
    customer: { toUpsert: { email: p.cliente.email, firstName: p.cliente.nombre, lastName: p.cliente.apellido } },
    customAttributes: [
      ...p.atributos,
      { key: 'medio_pago', value: 'Tarjeta (Mobbex)' },
      { key: 'mobbex_operacion', value: pago.idOperacion },
      { key: 'mobbex_cuotas', value: String(pago.cuotas) },
      ...atributosEntrega(p),
    ],
    lineItems,
    ...metafieldVisita(p.visita, p.medio),
    ...camposEnvio(p),
    ...(descuento > 0
      ? { discountCode: { itemFixedDiscountCode: { code: nombreDescuento, amountSet: money(descuento) } } }
      : {}),
    transactions: [{ kind: 'SALE', status: 'SUCCESS', gateway: 'Mobbex', amountSet: money(pago.total), test: modoTest() }],
  };
}

/**
 * Pedido por transferencia o efectivo: queda pendiente de pago, con el precio de contado (15% OFF) ya aplicado
 * en cada línea. Samaco lo marca como pagado en Shopify cuando llega la plata.
 */
export async function crearOrdenTransferencia(p: PedidoPendiente): Promise<string | null> {
  const money = (n: number) => ({ shopMoney: { amount: n.toFixed(2), currencyCode: 'ARS' } });
  const tag = `ref-${p.ref}`;
  const medio = p.medio === 'efectivo' ? 'Efectivo en sucursal (15% OFF)' : 'Transferencia (15% OFF)';
  const r = await unaSolaVez(p.ref, () => buscarPorTag(tag), () => ordenar({
      email: p.cliente.email,
      phone: p.cliente.telefono || undefined,
      currency: 'ARS',
      taxesIncluded: true,
      financialStatus: 'PENDING',
      test: modoTest(),
      sourceName: 'checkout-propio',
      sourceIdentifier: p.ref,
      tags: [p.medio, 'checkout-propio', tag, ...tagCupon(p)],
      note: `${medio}. Pendiente de pago.`,
      customer: { toUpsert: { email: p.cliente.email, firstName: p.cliente.nombre, lastName: p.cliente.apellido } },
      customAttributes: [
        ...p.atributos,
        { key: 'medio_pago', value: medio },
        ...atributosEntrega(p),
      ],
      lineItems: p.lineas.map((l) => ({ variantId: l.variantId, quantity: l.cantidad, priceSet: money(l.precio), ...detalleCajas(l) })),
      ...metafieldVisita(p.visita, p.medio),
      ...camposEnvio(p),
      ...(p.cupon ? { discountCode: { itemFixedDiscountCode: { code: p.cupon.codigo, amountSet: money(p.cupon.monto) } } } : {}),
    }, false));
  if (r?.nuevo) await revisarVendidos(p.lineas.map((l) => l.variantId));
  return r?.pedido ?? null;
}
