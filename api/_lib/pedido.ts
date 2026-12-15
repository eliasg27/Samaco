// Crea en Shopify el pedido ya pagado en Mobbex. Lo usan el webhook y la página de vuelta (los dos pueden llegar,
// en cualquier orden, más de una vez): por eso es idempotente (el pedido se marca con el tag `mbx-<referencia>`).
import { admin } from './shopify.js';
import { consultarPago, modoTest, type PagoMobbex } from './mobbex.js';

export interface PedidoPendiente {
  /** Referencia enviada a Mobbex (única por intento de pago). */
  ref: string;
  lineas: { variantId: string; cantidad: number; precio: number }[];
  cliente: { nombre: string; apellido: string; email: string; telefono: string; dni: string };
  /** Atributos de facturación (los mismos del carrito: tipo_factura, dni/cuit, razón social…). */
  atributos: { key: string; value: string }[];
}

export type ResultadoPedido =
  | { estado: 'creado' | 'existente'; pedido: string; pago: PagoMobbex }
  | { estado: 'pendiente' | 'rechazado'; pago: PagoMobbex | null };

const err = (e: { message: string }[]) => e.map((x) => x.message).join('; ');

export async function crearPedidoSiPagado(p: PedidoPendiente): Promise<ResultadoPedido> {
  const pago = await consultarPago(p.ref);
  if (!pago) return { estado: 'pendiente', pago: null };
  if (pago.codigo !== '200') return { estado: Number(pago.codigo) >= 400 ? 'rechazado' : 'pendiente', pago };

  return crearOrden(p, pago);
}

/** Crea el pedido en Shopify para un pago aprobado. Idempotente por tag. En modo prueba el pedido sale marcado como test. */
export async function crearOrden(p: PedidoPendiente, pago: PagoMobbex): Promise<ResultadoPedido> {
  const tag = `mbx-${p.ref}`;
  const previo = await admin<{ orders: { nodes: { name: string }[] } }>(
    `query($q: String!) { orders(first: 1, query: $q) { nodes { name } } }`, { q: `tag:${tag}` });
  if (previo.orders.nodes[0]) return { estado: 'existente', pedido: previo.orders.nodes[0].name, pago };

  const subtotal = p.lineas.reduce((a, l) => a + l.precio * l.cantidad, 0);
  // Lo que cobró Mobbex puede ser menor (descuento por 1 pago) o mayor (interés de cuotas) que la suma de precios.
  const diferencia = Math.round((pago.total - subtotal) * 100) / 100;
  const money = (n: number) => ({ shopMoney: { amount: n.toFixed(2), currencyCode: 'ARS' } });

  const lineItems = [
    ...p.lineas.map((l) => ({ variantId: l.variantId, quantity: l.cantidad, priceSet: money(l.precio) })),
    ...(diferencia > 0.009
      ? [{ title: `Financiación ${pago.cuotasDescripcion || `${pago.cuotas} cuotas`}`, quantity: 1, priceSet: money(diferencia), requiresShipping: false, taxable: false }]
      : []),
  ];

  const data = await admin<{ orderCreate: { order: { name: string } | null; userErrors: { message: string }[] } }>(
    `mutation($order: OrderCreateOrderInput!, $options: OrderCreateOptionsInput) {
       orderCreate(order: $order, options: $options) { order { name } userErrors { message } }
     }`,
    {
      order: {
        email: p.cliente.email,
        phone: p.cliente.telefono || undefined,
        currency: 'ARS',
        taxesIncluded: true,
        financialStatus: 'PAID',
        test: modoTest(),
        sourceName: 'checkout-propio',
        sourceIdentifier: p.ref,
        tags: [tag, 'checkout-propio', 'mobbex'],
        note: `Mobbex ${pago.idOperacion} · ${pago.medio} · ${pago.cuotasDescripcion || `${pago.cuotas} cuota(s)`} · cobrado $${pago.total}`,
        customer: { toUpsert: { email: p.cliente.email, firstName: p.cliente.nombre, lastName: p.cliente.apellido } },
        customAttributes: [
          ...p.atributos,
          { key: 'medio_pago', value: 'Tarjeta (Mobbex)' },
          { key: 'mobbex_operacion', value: pago.idOperacion },
          { key: 'mobbex_cuotas', value: String(pago.cuotas) },
          { key: 'retiro', value: 'Retiro en sucursal' },
        ],
        lineItems,
        ...(diferencia < -0.009
          ? { discountCode: { itemFixedDiscountCode: { code: `Descuento ${pago.cuotasDescripcion || 'Mobbex'}`, amountSet: money(-diferencia) } } }
          : {}),
        transactions: [{ kind: 'SALE', status: 'SUCCESS', gateway: 'Mobbex', amountSet: money(pago.total), test: modoTest() }],
      },
      options: { inventoryBehaviour: 'DECREMENT_OBEYING_POLICY', sendReceipt: true },
    },
  );
  const { order, userErrors } = data.orderCreate;
  if (!order || userErrors.length) throw new Error(`orderCreate: ${err(userErrors) || 'sin pedido'}`);
  return { estado: 'creado', pedido: order.name, pago };
}

/**
 * Pedido por transferencia o efectivo: queda pendiente de pago, con el precio de contado (15% OFF) ya aplicado
 * en cada línea. Samaco lo marca como pagado en Shopify cuando llega la plata.
 */
export async function crearOrdenTransferencia(p: PedidoPendiente): Promise<string> {
  const money = (n: number) => ({ shopMoney: { amount: n.toFixed(2), currencyCode: 'ARS' } });
  const data = await admin<{ orderCreate: { order: { name: string } | null; userErrors: { message: string }[] } }>(
    `mutation($order: OrderCreateOrderInput!, $options: OrderCreateOptionsInput) {
       orderCreate(order: $order, options: $options) { order { name } userErrors { message } }
     }`,
    {
      order: {
        email: p.cliente.email,
        phone: p.cliente.telefono || undefined,
        currency: 'ARS',
        taxesIncluded: true,
        financialStatus: 'PENDING',
        test: modoTest(),
        sourceName: 'checkout-propio',
        sourceIdentifier: p.ref,
        tags: ['transferencia', 'checkout-propio', `ref-${p.ref}`],
        note: 'Transferencia o efectivo (15% OFF). Pendiente de pago.',
        customer: { toUpsert: { email: p.cliente.email, firstName: p.cliente.nombre, lastName: p.cliente.apellido } },
        customAttributes: [
          ...p.atributos,
          { key: 'medio_pago', value: 'Transferencia o efectivo (15% OFF)' },
          { key: 'retiro', value: 'Retiro en sucursal' },
        ],
        lineItems: p.lineas.map((l) => ({ variantId: l.variantId, quantity: l.cantidad, priceSet: money(l.precio) })),
      },
      options: { inventoryBehaviour: 'DECREMENT_OBEYING_POLICY', sendReceipt: true },
    },
  );
  const { order, userErrors } = data.orderCreate;
  if (!order || userErrors.length) throw new Error(`orderCreate: ${err(userErrors) || 'sin pedido'}`);
  return order.name;
}
