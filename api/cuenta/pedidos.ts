// GET /api/cuenta/pedidos — datos y compras del cliente logueado (?datos=1: solo nombre, email y teléfono).
// POST /api/cuenta/pedidos?comprobante=1024 — sube el comprobante de una transferencia (el archivo va en el cuerpo).
// POST /api/cuenta/pedidos?solicitud — ayuda o arrepentimiento. No pide ingresar: lo exige la Disposición 954/2025.
// El navegador manda el token del ingreso con código de Shopify: cada uno ve únicamente lo suyo.
import { clienteLogueado, respuesta } from '../_lib/shopify.js';
import { cuentaDe } from '../_lib/compras.js';
import { guardarComprobante, MAX_BYTES, tipoDe } from '../_lib/comprobante.js';
import { excedido, ipDe } from '../_lib/limite.js';
import { guardarSolicitud } from '../_lib/postventa.js';
import { errorSolicitud, esTipo } from '../../src/postventa/tipos.js';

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

const ERRORES = {
  'sin-pedido': [404, 'No encontramos ese pedido en tu cuenta.'],
  'no-corresponde': [409, 'Este pedido ya no espera un comprobante.'],
  demasiados: [409, 'Ya subiste varios comprobantes de este pedido. Si falta algo, escribinos por WhatsApp.'],
} as const;

const falla = (status: number, error: string) => respuesta(status, { ok: false, error });

async function solicitud(request: Request) {
  try {
    const x = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!x || !esTipo(x.tipo) || !/^[0-9a-f-]{36}$/i.test(String(x.intento))) return falla(400, 'Solicitud inválida.');
    if (x.web) return respuesta(200, { ok: true, codigo: 'PV-0000000' }); // Campo trampa: lo completan los bots.
    if (excedido(`solicitud:${ipDe(request)}`, 6, 15 * 60_000)) return falla(429, 'Mandaste varias solicitudes seguidas. Esperá unos minutos o escribinos por WhatsApp.');
    const linea = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
    const datos = { tipo: x.tipo, nombre: linea(x.nombre, 100), contacto: linea(x.contacto, 120), pedido: linea(x.pedido, 30), mensaje: String(x.mensaje ?? '').trim().slice(0, 2000) };
    const error = errorSolicitud(datos);
    if (error) return falla(400, error);
    return respuesta(200, { ok: true, codigo: await guardarSolicitud(datos, String(x.intento).toLowerCase()) });
  } catch (e) {
    console.error('[cuenta/solicitud]', (e as Error).message);
    return falla(500, 'No pudimos registrar tu solicitud. Probá de nuevo o escribinos por WhatsApp.');
  }
}

export async function POST(request: Request) {
  if (new URL(request.url).searchParams.has('solicitud')) return solicitud(request);
  try {
    const numero = new URL(request.url).searchParams.get('comprobante') ?? '';
    if (!/^\d{1,12}$/.test(numero)) return falla(400, 'Pedido inválido.');
    if (Number(request.headers.get('content-length') ?? 0) > MAX_BYTES) return falla(413, 'El archivo pesa más de 4 MB.');
    const sesion = await clienteLogueado(request.headers.get('authorization'));
    if (!sesion) return falla(401, 'sin-sesion');
    if (excedido(`comprobante:${sesion.id}`, 10, 10 * 60_000)) return falla(429, 'Subiste varios archivos seguidos. Esperá unos minutos.');
    const archivo = new Uint8Array(await request.arrayBuffer());
    if (archivo.length > MAX_BYTES) return falla(413, 'El archivo pesa más de 4 MB.');
    const tipo = tipoDe(archivo);
    if (!tipo) return falla(415, 'Subí una foto (JPG o PNG) o un PDF.');
    const r = await guardarComprobante(sesion.id, numero, archivo, tipo);
    return r === 'ok' ? respuesta(200, { ok: true }) : falla(ERRORES[r][0], ERRORES[r][1]);
  } catch (e) {
    console.error('[cuenta/comprobante]', (e as Error).message);
    return falla(500, 'No pudimos subir el comprobante. Probá de nuevo o mandalo por WhatsApp.');
  }
}
