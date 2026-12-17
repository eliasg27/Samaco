// Mails que manda el sitio (carrito sin terminar, opinión, "te extrañamos"). La lógica está en _lib/envios.ts.
//   POST /api/correo?carrito        guarda el carrito de quien escribió su email en /pagar
//   GET  /api/correo?enviar         tarea diaria (cron de vercel.json)
//   GET  /api/correo?estado         si Gmail está configurado y acepta la conexión. No manda nada.
//   GET/POST /api/correo?baja=…     página para dejar de recibir mails / confirmación (también el botón de Gmail)
import { correoListo, probarConexion } from './_lib/correo.js';
import { darDeBaja, emailValido, enviarPendientes, guardarCarrito, leerBaja, nombreLimpio } from './_lib/envios.js';
import { excedido, ipDe } from './_lib/limite.js';
import { respuesta } from './_lib/shopify.js';

async function carrito(request: Request) {
  if (!correoListo()) return respuesta(200, { ok: true });
  if (excedido(`carrito:${ipDe(request)}`, 20, 15 * 60_000)) return respuesta(429, { ok: false });
  try {
    const { email, nombre, lineas } = await request.json() as { email?: unknown; nombre?: unknown; lineas?: { variantId?: unknown; cantidad?: unknown }[] };
    const validas = (Array.isArray(lineas) ? lineas : []).slice(0, 20).flatMap((l) =>
      (/^gid:\/\/shopify\/ProductVariant\/\d+$/.test(String(l?.variantId)) && Number.isInteger(l.cantidad) && Number(l.cantidad) > 0 && Number(l.cantidad) <= 999
        ? [{ v: String(l.variantId), c: Number(l.cantidad) }] : []));
    if (!emailValido(email) || !validas.length) return respuesta(400, { ok: false });
    await guardarCarrito(email, nombreLimpio(nombre), validas);
    return respuesta(200, { ok: true });
  } catch (e) {
    console.error('[correo] carrito', (e as Error).message);
    return respuesta(500, { ok: false });
  }
}

/** Es pública, pero solo manda lo que ya correspondía mandar, una vez, y en horario razonable. */
async function tareaDiaria() {
  if (!correoListo()) {
    // Solo nombres, nunca valores: sirve para ver si falta una variable o está mal escrita.
    const nombres = Object.keys(process.env).filter((k) => /mail|clave|usuario|resena/i.test(k)).map((k) => `${JSON.stringify(k)}${process.env[k] ? '' : ' (vacía)'}`);
    console.log('[correo] apagado. Variables parecidas:', nombres.join(', ') || 'ninguna');
    return respuesta(200, { ok: true, apagado: true });
  }
  const hora = (new Date().getUTCHours() + 21) % 24; // Mendoza, UTC-3
  if (hora < 9 || hora >= 20) return respuesta(200, { ok: true, fueraDeHorario: true });
  if (excedido('correo-enviar', 2, 10 * 60_000)) return respuesta(429, { ok: false });
  try {
    const r = await enviarPendientes();
    console.log('[correo]', JSON.stringify(r));
    return respuesta(r.errores ? 500 : 200, { ok: !r.errores });
  } catch (e) {
    console.error('[correo] tarea', (e as Error).message);
    return respuesta(500, { ok: false });
  }
}

const pagina = (status: number, titulo: string, cuerpo: string) => new Response(`<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${titulo} | Samaco</title></head>
<body style="margin:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#1e293b">
<main style="max-width:440px;margin:12vh auto;padding:32px 28px;background:#fff;border-radius:14px;text-align:center">
<img src="/logo-samaco.png" alt="Samaco" height="32" style="margin-bottom:20px"><h1 style="font-size:22px;margin:0 0 12px">${titulo}</h1>${cuerpo}
<p style="margin:24px 0 0"><a href="/" style="color:#1B4F8C;font-weight:bold">Ir a la tienda</a></p></main></body></html>`,
{ status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });

// El link solo muestra un botón: algunos antivirus abren los links de los mails y darían de baja sin querer.
async function baja(token: string, confirmar: boolean) {
  const datos = leerBaja(token);
  if (!datos) return pagina(400, 'El link no es válido', '<p>Abrilo de nuevo desde el mail que te mandamos.</p>');
  if (!confirmar) return pagina(200, '¿No querés recibir más mails?', `<p style="line-height:1.5">No te vamos a mandar recordatorios ni promociones. Los avisos de tus compras te siguen llegando.</p>
<form method="post"><button style="background:#1B4F8C;color:#fff;border:0;border-radius:8px;padding:14px 24px;font-size:15px;font-weight:bold;cursor:pointer">No recibir más mails</button></form>`);
  try {
    await darDeBaja(datos);
    return pagina(200, 'Listo', '<p>No vas a recibir más recordatorios ni promociones.</p>');
  } catch (e) {
    console.error('[correo] baja', (e as Error).message);
    return pagina(500, 'No pudimos darte de baja', '<p>Probá de nuevo en unos minutos.</p>');
  }
}

/** Para comprobar la configuración después de cargar las variables. Solo dice sí o no: nunca muestra datos. */
async function estado(request: Request) {
  if (excedido(`correo-estado:${ipDe(request)}`, 5, 10 * 60_000)) return respuesta(429, { ok: false });
  if (!correoListo()) return respuesta(200, { configurado: false });
  try {
    await probarConexion();
    return respuesta(200, { configurado: true, conexion: 'ok' });
  } catch (e) {
    console.error('[correo] conexión', (e as Error).message);
    return respuesta(200, { configurado: true, conexion: 'rechazada' });
  }
}

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  if (q.has('estado')) return estado(request);
  if (q.has('baja')) return baja(q.get('baja')!, false);
  return q.has('enviar') ? tareaDiaria() : respuesta(404, { ok: false });
}
export async function POST(request: Request) {
  const q = new URL(request.url).searchParams;
  if (q.has('baja')) return baja(q.get('baja')!, true);
  return q.has('carrito') ? carrito(request) : respuesta(404, { ok: false });
}
