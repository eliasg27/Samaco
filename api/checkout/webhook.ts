// POST /api/checkout/webhook?p=<pedido sellado> — aviso de Mobbex. No se confía en el cuerpo: el pedido sale del
// sello firmado y el pago se vuelve a consultar a Mobbex antes de crear nada en Shopify.
// GET /api/checkout/webhook?p=… — lo usa la página de vuelta para ver el estado (y crear el pedido si el webhook no llegó).
//
// Además (para no sumar funciones): los avisos de Shopify (POST firmado) de stock, pedido pagado y reembolso, y la revisión
// diaria de stock (GET ?revisar-stock).
import { respuesta } from '../_lib/shopify.js';
import { abrir } from '../_lib/mobbex.js';
import { sucursalPorId } from '../../src/lib/sucursales.js';
import { crearPedidoSiPagado, type PedidoPendiente } from '../_lib/pedido.js';
import { excedido } from '../_lib/limite.js';
import { medirReembolso, medirVenta, type AvisoReembolso } from '../_lib/analytics.js';
import { firmaValida, revisarProductos, revisarTodo } from '../_lib/stock.js';

async function procesar(request: Request) {
  const pendiente = abrir<PedidoPendiente>(new URL(request.url).searchParams.get('p'));
  if (!pendiente) return respuesta(400, { ok: false, error: 'Pedido inválido.' });
  try {
    const r = await crearPedidoSiPagado(pendiente);
    // Al webhook se le contesta error si el pedido no quedó resuelto, para que Mobbex reintente.
    if (request.method === 'POST' && (r.estado === 'procesando' || !r.pago)) return respuesta(503, { ok: false, error: 'Todavía sin resolver.' });
    return respuesta(200, {
      ok: true,
      sucursal: pendiente.entrega.tipo === 'retiro' ? sucursalPorId(pendiente.entrega.sucursal)?.name : undefined,
      estado: r.estado,
      ...('pedido' in r ? { pedido: r.pedido } : {}),
      ...(r.pago ? { total: r.pago.total, cuotas: r.pago.cuotasDescripcion || `${r.pago.cuotas} cuota(s)` } : {}),
    });
  } catch (e) {
    console.error('[checkout/webhook]', (e as Error).message);
    // 500: Mobbex reintenta el webhook.
    return respuesta(500, { ok: false, error: 'No se pudo registrar el pedido.' });
  }
}

/**
 * Avisos de Shopify: variante sin stock o con stock de nuevo, pedido pagado y reembolso (los dos últimos, para Analytics).
 * Con error 500 o 503 Shopify reintenta.
 */
async function avisoShopify(request: Request) {
  const cuerpo = await request.text();
  if (!firmaValida(cuerpo, request.headers.get('x-shopify-hmac-sha256'))) return respuesta(401, { ok: false });
  const tema = request.headers.get('x-shopify-topic');
  try {
    if (tema === 'orders/paid' || tema === 'refunds/create') {
      const datos = JSON.parse(cuerpo);
      const r = tema === 'orders/paid' ? await medirVenta(`gid://shopify/Order/${datos.id}`) : await medirReembolso(datos as AvisoReembolso);
      return respuesta(r === 'ocupado' ? 503 : 200, { ok: r !== 'ocupado' });
    }
    const { product_id: id } = JSON.parse(cuerpo) as { product_id?: number };
    if (id) await revisarProductos([`gid://shopify/Product/${id}`]);
    return respuesta(200, { ok: true });
  } catch (e) {
    console.error('[aviso]', tema, (e as Error).message);
    return respuesta(500, { ok: false });
  }
}

/** Es pública pero inofensiva (solo aplica la regla de stock): se limita para que nadie la use para cargar la tienda. */
async function revisionDiaria() {
  if (excedido('revisar-stock', 2, 10 * 60_000)) return respuesta(429, { ok: false });
  try {
    const { revisados, cambios, errores } = await revisarTodo();
    return respuesta(errores ? 500 : 200, { ok: !errores, revisados, cambios: cambios.length, errores });
  } catch (e) {
    console.error('[stock] revisión', (e as Error).message);
    return respuesta(500, { ok: false });
  }
}

export const POST = (request: Request) => (request.headers.has('x-shopify-topic') ? avisoShopify(request) : procesar(request));
export const GET = (request: Request) => (new URL(request.url).searchParams.has('revisar-stock') ? revisionDiaria() : procesar(request));
