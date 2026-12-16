// POST /api/checkout/webhook?p=<pedido sellado> — aviso de Mobbex. No se confía en el cuerpo: el pedido sale del
// sello firmado y el pago se vuelve a consultar a Mobbex antes de crear nada en Shopify.
// GET /api/checkout/webhook?p=… — lo usa la página de vuelta para ver el estado (y crear el pedido si el webhook no llegó).
//
// Además (para no sumar funciones): los avisos de stock de Shopify (POST firmado) y la revisión diaria (GET ?revisar-stock).
import { respuesta } from '../_lib/shopify.js';
import { abrir } from '../_lib/mobbex.js';
import { sucursalPorId } from '../../src/lib/sucursales.js';
import { crearPedidoSiPagado, type PedidoPendiente } from '../_lib/pedido.js';
import { excedido } from '../_lib/limite.js';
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

/** Shopify avisa que una variante se quedó sin stock o volvió a tener. Con error 500 reintenta. */
async function avisoStock(request: Request) {
  const cuerpo = await request.text();
  if (!firmaValida(cuerpo, request.headers.get('x-shopify-hmac-sha256'))) return respuesta(401, { ok: false });
  try {
    const { product_id: id } = JSON.parse(cuerpo) as { product_id?: number };
    if (id) await revisarProductos([`gid://shopify/Product/${id}`]);
    return respuesta(200, { ok: true });
  } catch (e) {
    console.error('[stock] aviso', (e as Error).message);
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

export const POST = (request: Request) => (request.headers.has('x-shopify-topic') ? avisoStock(request) : procesar(request));
export const GET = (request: Request) => (new URL(request.url).searchParams.has('revisar-stock') ? revisionDiaria() : procesar(request));
