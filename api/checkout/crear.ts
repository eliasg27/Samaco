// POST /api/checkout/crear — arma el pago en Mobbex (prueba del checkout propio, solo tarjeta).
// El navegador manda QUÉ compra (variante + cantidad) y sus datos; los precios se leen acá de Shopify,
// nunca se confía en el precio que manda el navegador.
import { randomBytes } from 'node:crypto';
import { admin, respuesta } from '../_lib/shopify.js';
import { crearCheckout, sellar } from '../_lib/mobbex.js';
import { excedido, ipDe } from '../_lib/limite.js';
import { aAtributos, dniValido, validarFacturacion, type DatosFacturacion } from '../../src/lib/facturacion.js';
import { sucursalPorId } from '../../src/lib/sucursales.js';
import { crearOrdenTransferencia, SinStock, type PedidoPendiente } from '../_lib/pedido.js';

interface Entrada {
  medio?: 'tarjeta' | 'transferencia';
  lineas?: { variantId?: string; cantidad?: number }[];
  cliente?: { nombre?: string; apellido?: string; email?: string; telefono?: string };
  facturacion?: DatosFacturacion;
  /** Dónde retira. */
  sucursal?: string;
  /** Id del intento (uuid del navegador): si se reenvía el mismo pedido por transferencia, no se duplica. */
  intento?: string;
}

interface Variante {
  id: string; price: string; inventoryQuantity: number | null; inventoryPolicy: 'DENY' | 'CONTINUE'; inventoryItem: { tracked: boolean };
  product: { title: string; status: string; contado: { value: string } | null };
}

export async function POST(request: Request) {
  if (excedido(`checkout:${ipDe(request)}`, 10, 15 * 60_000)) return respuesta(429, { ok: false, error: 'Demasiados intentos. Probá en unos minutos.' });
  let input: Entrada;
  try { input = await request.json(); } catch { return respuesta(400, { ok: false, error: 'Datos inválidos.' }); }

  const c = input.cliente ?? {};
  const f = input.facturacion;
  const lineasIn = (input.lineas ?? []).filter((l) => l.variantId?.startsWith('gid://shopify/ProductVariant/') && Number.isInteger(l.cantidad) && l.cantidad! > 0 && l.cantidad! <= 999);
  // Una línea por variante: el stock se controla sobre el total pedido.
  const cantidades = new Map<string, number>();
  for (const l of lineasIn) cantidades.set(l.variantId!, (cantidades.get(l.variantId!) ?? 0) + l.cantidad!);
  if (!lineasIn.length || lineasIn.length > 20) return respuesta(400, { ok: false, error: 'El carrito está vacío.' });
  if (!c.nombre?.trim() || !c.apellido?.trim() || !/^\S+@\S+\.\S+$/.test(c.email ?? '') || (c.telefono ?? '').replace(/\D/g, '').length < 8) {
    return respuesta(400, { ok: false, error: 'Completá nombre, apellido, email y teléfono.' });
  }
  if (!f || Object.keys(validarFacturacion(f)).length) return respuesta(400, { ok: false, error: 'Revisá los datos de facturación.' });
  const sucursal = sucursalPorId(input.sucursal);
  if (!sucursal) return respuesta(400, { ok: false, error: 'Elegí en qué sucursal retirás.' });
  const dni = f.tipo === 'consumidor' ? f.dni.replace(/\D/g, '') : f.cuit.replace(/\D/g, '');
  if (f.tipo === 'consumidor' && !dniValido(dni)) return respuesta(400, { ok: false, error: 'DNI inválido.' });

  try {
    // Precio de lista vigente en Shopify (pago con tarjeta = precio de lista; los descuentos de plan los aplica Mobbex).
    const { nodes } = await admin<{ nodes: (Variante | null)[] }>(
      `query($ids: [ID!]!) { nodes(ids: $ids) { ... on ProductVariant { id price inventoryQuantity inventoryPolicy inventoryItem { tracked } product { title status contado: metafield(namespace: "samaco", key: "precio_contado") { value } } } } }`,
      { ids: [...cantidades.keys()] });
    const lineas: PedidoPendiente['lineas'] = [];
    const faltantes: string[] = [];
    for (const [variantId, cantidad] of cantidades) {
      const v = nodes.find((n) => n?.id === variantId);
      if (!v) return respuesta(409, { ok: false, error: 'Un producto del carrito ya no está disponible. Sacalo del carrito para seguir.' });
      if (v.product.status !== 'ACTIVE') { faltantes.push(`${v.product.title}: ya no está disponible`); continue; }
      const stock = Math.max(0, v.inventoryQuantity ?? 0);
      if (v.inventoryItem.tracked && v.inventoryPolicy === 'DENY' && stock < cantidad) {
        faltantes.push(stock ? `${v.product.title}: ${stock === 1 ? 'queda 1 unidad' : `quedan ${stock} unidades`}` : `${v.product.title}: sin stock`);
        continue;
      }
      // Tarjeta: precio de lista (Mobbex aplica sus descuentos). Transferencia/efectivo: precio de contado (15% OFF).
      const lista = Number(v.price);
      const contado = v.product.contado ? Math.round(Number(v.product.contado.value)) : Math.round(lista * 0.85);
      lineas.push({ variantId: v.id, cantidad, precio: input.medio === 'transferencia' ? contado : lista });
    }
    if (faltantes.length) return respuesta(409, { ok: false, error: `No hay stock suficiente. ${faltantes.join(' · ')}. Corregilo en el carrito para seguir.` });
    const total = lineas.reduce((a, l) => a + l.precio * l.cantidad, 0);

    const ref = input.medio === 'transferencia' && /^[0-9a-f-]{36}$/.test(input.intento ?? '')
      ? `SAM-${input.intento!.replace(/-/g, '')}` // sin guiones: los tags de Shopify admiten 40 caracteres
      : `SAM-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
    const pendiente: PedidoPendiente = {
      ref, lineas,
      cliente: { nombre: c.nombre.trim(), apellido: c.apellido.trim(), email: c.email!.trim().toLowerCase(), telefono: c.telefono!.trim(), dni },
      atributos: aAtributos(f),
      sucursal: sucursal.id,
    };
    if (input.medio === 'transferencia') {
      const pedido = await crearOrdenTransferencia(pendiente);
      if (!pedido) return respuesta(503, { ok: false, error: 'Tu pedido se está procesando. Esperá unos segundos y volvé a confirmar.' });
      return respuesta(200, { ok: true, pedido, total, sucursal: sucursal.name, instrucciones: process.env.TRANSFERENCIA_DATOS ?? '' });
    }
    const sello = sellar(pendiente);
    // Mobbex exige URLs públicas: en local se fuerza con CHECKOUT_ORIGEN (ej. el dominio de la tienda).
    const origen = process.env.CHECKOUT_ORIGEN ?? new URL(request.url).origin;
    const mobbex = await crearCheckout({
      total,
      descripcion: `Samaco · ${lineas.reduce((a, l) => a + l.cantidad, 0)} producto(s)`,
      referencia: ref,
      cliente: { nombre: `${pendiente.cliente.nombre} ${pendiente.cliente.apellido}`, email: pendiente.cliente.email, dni, telefono: pendiente.cliente.telefono },
      urlRetorno: `${origen}/pagar/resultado?p=${encodeURIComponent(sello)}`,
      urlWebhook: `${origen}/api/checkout/webhook?p=${encodeURIComponent(sello)}`,
    });
    return respuesta(200, { ok: true, url: mobbex.url, total });
  } catch (e) {
    if (e instanceof SinStock) return respuesta(409, { ok: false, error: 'Se acaba de agotar un producto de tu carrito. Revisalo para seguir.' });
    console.error('[checkout/crear]', (e as Error).message);
    return respuesta(500, { ok: false, error: 'No pudimos iniciar el pago. Probá de nuevo.' });
  }
}
