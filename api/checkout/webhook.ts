// POST /api/checkout/webhook?p=<pedido sellado> — aviso de Mobbex. No se confía en el cuerpo: el pedido sale del
// sello firmado y el pago se vuelve a consultar a Mobbex antes de crear nada en Shopify.
// GET /api/checkout/webhook?p=… — lo usa la página de vuelta para ver el estado (y crear el pedido si el webhook no llegó).
import { respuesta } from '../_lib/shopify.js';
import { abrir } from '../_lib/mobbex.js';
import { crearPedidoSiPagado, type PedidoPendiente } from '../_lib/pedido.js';

async function procesar(request: Request) {
  const pendiente = abrir<PedidoPendiente>(new URL(request.url).searchParams.get('p'));
  if (!pendiente) return respuesta(400, { ok: false, error: 'Pedido inválido.' });
  try {
    const r = await crearPedidoSiPagado(pendiente);
    return respuesta(200, {
      ok: true,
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

export const POST = procesar;
export const GET = procesar;
