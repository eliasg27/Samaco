// POST /api/checkout/crear — arma el pago en Mobbex (prueba del checkout propio, solo tarjeta).
// El navegador manda QUÉ compra (variante + cantidad) y sus datos; los precios se leen acá de Shopify,
// nunca se confía en el precio que manda el navegador.
import { randomBytes } from 'node:crypto';
import { admin, respuesta } from '../_lib/shopify.js';
import { crearCheckout, sellar } from '../_lib/mobbex.js';
import { excedido, ipDe } from '../_lib/limite.js';
import { aAtributos, dniValido, validarFacturacion, type DatosFacturacion } from '../../src/lib/facturacion.js';
import { crearOrdenTransferencia, type PedidoPendiente } from '../_lib/pedido.js';

interface Entrada {
  medio?: 'tarjeta' | 'transferencia';
  lineas?: { variantId?: string; cantidad?: number }[];
  cliente?: { nombre?: string; apellido?: string; email?: string; telefono?: string };
  facturacion?: DatosFacturacion;
}

export async function POST(request: Request) {
  if (excedido(`checkout:${ipDe(request)}`, 10, 15 * 60_000)) return respuesta(429, { ok: false, error: 'Demasiados intentos. Probá en unos minutos.' });
  let input: Entrada;
  try { input = await request.json(); } catch { return respuesta(400, { ok: false, error: 'Datos inválidos.' }); }

  const c = input.cliente ?? {};
  const f = input.facturacion;
  const lineasIn = (input.lineas ?? []).filter((l) => l.variantId?.startsWith('gid://shopify/ProductVariant/') && Number.isInteger(l.cantidad) && l.cantidad! > 0 && l.cantidad! <= 999);
  if (!lineasIn.length || lineasIn.length > 20) return respuesta(400, { ok: false, error: 'El carrito está vacío.' });
  if (!c.nombre?.trim() || !c.apellido?.trim() || !/^\S+@\S+\.\S+$/.test(c.email ?? '') || (c.telefono ?? '').replace(/\D/g, '').length < 8) {
    return respuesta(400, { ok: false, error: 'Completá nombre, apellido, email y teléfono.' });
  }
  if (!f || Object.keys(validarFacturacion(f)).length) return respuesta(400, { ok: false, error: 'Revisá los datos de facturación.' });
  const dni = f.tipo === 'consumidor' ? f.dni.replace(/\D/g, '') : f.cuit.replace(/\D/g, '');
  if (f.tipo === 'consumidor' && !dniValido(dni)) return respuesta(400, { ok: false, error: 'DNI inválido.' });

  try {
    // Precio de lista vigente en Shopify (pago con tarjeta = precio de lista; los descuentos de plan los aplica Mobbex).
    const { nodes } = await admin<{ nodes: ({ id: string; price: string; product: { title: string; contado: { value: string } | null } } | null)[] }>(
      `query($ids: [ID!]!) { nodes(ids: $ids) { ... on ProductVariant { id price product { title contado: metafield(namespace: "samaco", key: "precio_contado") { value } } } } }`,
      { ids: lineasIn.map((l) => l.variantId) });
    const lineas: PedidoPendiente['lineas'] = [];
    for (const l of lineasIn) {
      const v = nodes.find((n) => n?.id === l.variantId);
      if (!v) return respuesta(400, { ok: false, error: 'Un producto del carrito ya no está disponible.' });
      // Tarjeta: precio de lista (Mobbex aplica sus descuentos). Transferencia/efectivo: precio de contado (15% OFF).
      const lista = Number(v.price);
      const contado = v.product.contado ? Math.round(Number(v.product.contado.value)) : Math.round(lista * 0.85);
      lineas.push({ variantId: v.id, cantidad: l.cantidad!, precio: input.medio === 'transferencia' ? contado : lista });
    }
    const total = lineas.reduce((a, l) => a + l.precio * l.cantidad, 0);

    const ref = `SAM-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
    const pendiente: PedidoPendiente = {
      ref, lineas,
      cliente: { nombre: c.nombre.trim(), apellido: c.apellido.trim(), email: c.email!.trim().toLowerCase(), telefono: c.telefono!.trim(), dni },
      atributos: aAtributos(f),
    };
    if (input.medio === 'transferencia') {
      const pedido = await crearOrdenTransferencia(pendiente);
      return respuesta(200, { ok: true, pedido, total, instrucciones: process.env.TRANSFERENCIA_DATOS ?? '' });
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
    console.error('[checkout/crear]', (e as Error).message);
    return respuesta(500, { ok: false, error: 'No pudimos iniciar el pago. Probá de nuevo.' });
  }
}
