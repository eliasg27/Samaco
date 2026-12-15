// GET /api/cuenta/pedidos — datos y compras del cliente logueado (?datos=1: solo nombre, email y teléfono).
// El navegador manda el token del ingreso con código de Shopify: cada uno ve únicamente lo suyo.
import { clienteLogueado, respuesta } from '../_lib/shopify.js';
import { cuentaDe } from '../_lib/compras.js';

export async function GET(request: Request) {
  try {
    const sesion = await clienteLogueado(request.headers.get('authorization'));
    if (!sesion) return respuesta(401, { error: 'sin-sesion' });
    const cuenta = await cuentaDe(sesion.id, sesion.email, new URL(request.url).searchParams.has('datos'));
    return cuenta ? respuesta(200, cuenta) : respuesta(404, { error: 'sin-cliente' });
  } catch (e) {
    console.error('[cuenta/pedidos]', (e as Error).message);
    return respuesta(500, { error: 'error' });
  }
}
