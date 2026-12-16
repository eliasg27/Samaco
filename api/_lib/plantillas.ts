// Los mails que manda el sitio: carrito sin terminar, pedido de opinión y "te extrañamos". Mismo diseño que los de
// compra (emails/src/layout.mjs). Vista previa: node scripts/mails-vista.mjs
import { boton, caja, color, fila, layout, notaSuave, parrafo, subtitulo, tablaFilas, titulo } from '../../emails/src/layout.mjs';
import { ENVIO_SIN_CARGO_DESDE, KM_SIN_CARGO } from '../../src/lib/entrega.js';
import { WHATSAPP, waLink } from '../../src/contacto.js';

export const SITIO = 'https://tienda.samaco.com.ar';

export interface ProductoMail { nombre: string; imagen?: string; precio: number; cantidad?: string; url: string }
export interface Contenido { asunto: string; html: string; texto: string }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-AR')}`;
const f = 'font-family:Arial,Helvetica,sans-serif;';
/** Para medir las visitas que trae cada mail. */
export const conMarca = (url: string, campana: string) => `${url}${url.includes('?') ? '&' : '?'}utm_source=mail&utm_medium=email&utm_campaign=${campana}`;

const productos = (lista: ProductoMail[], campana: string) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px;">${lista.map((p) => `
  <tr>
    <td width="68" style="padding:10px 12px 10px 0;border-bottom:1px solid ${color.borde};vertical-align:top;">${p.imagen ? `<img src="${esc(p.imagen)}" alt="" width="56" height="56" style="display:block;width:56px;height:56px;border-radius:8px;border:1px solid ${color.borde};object-fit:contain;">` : ''}</td>
    <td style="${f}padding:10px 0;border-bottom:1px solid ${color.borde};font-size:14px;line-height:1.4;color:${color.texto};vertical-align:top;">
      <a href="${esc(conMarca(p.url, campana))}" style="color:${color.texto};text-decoration:none;font-weight:bold;">${esc(p.nombre)}</a>${p.cantidad ? `<br><span style="color:${color.suave};">${esc(p.cantidad)}</span>` : ''}
    </td>
    <td align="right" style="${f}padding:10px 0 10px 12px;border-bottom:1px solid ${color.borde};font-size:14px;color:${color.texto};vertical-align:top;white-space:nowrap;">${pesos(p.precio)}</td>
  </tr>`).join('')}
</table>`;

function armar(asunto: string, preheader: string, cuerpo: string, motivo: string, urlBaja?: string): Contenido {
  const pie = `
      <p style="${f}margin:0 0 14px;font-size:14px;line-height:1.7;color:${color.suave};">
        <a href="https://wa.me/${WHATSAPP}" style="color:${color.primario};font-weight:bold;text-decoration:none;">WhatsApp</a>
        &nbsp;·&nbsp; <a href="${SITIO}/sucursales" style="color:${color.primario};text-decoration:none;">Sucursales</a>
        &nbsp;·&nbsp; <a href="${SITIO}" style="color:${color.primario};text-decoration:none;">tienda.samaco.com.ar</a>
      </p>
      <p style="${f}margin:0;font-size:12px;line-height:1.6;color:${color.suave};">
        ${motivo}${urlBaja ? ` <a href="${esc(urlBaja)}" style="color:${color.suave};">No quiero recibir más estos mails</a>.` : ''}
      </p>`;
  const html = layout({ preheader, cuerpo, sitio: SITIO, pie });
  // Versión de texto: la piden los filtros de spam y algunos lectores.
  const texto = `${cuerpo}${pie}`
    .replace(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (_, url, t) => `${t} (${url})`)
    .replace(/<\/(p|tr|h1|h2|table)>|<br>/g, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { asunto, html, texto };
}

const hola = (nombre: string, resto: string) => (nombre ? `${esc(nombre)}, ${resto}` : resto[0].toUpperCase() + resto.slice(1));

export function mailCarrito(d: { nombre: string; productos: ProductoMail[]; contado: number; urlCarrito: string; urlBaja: string; segundo: boolean }): Contenido {
  const campana = d.segundo ? 'carrito-2' : 'carrito-1';
  const total = d.productos.reduce((a, p) => a + p.precio, 0);
  return armar(
    d.segundo ? '¿Te ayudamos a terminar tu compra?' : 'Tu carrito te espera',
    d.segundo ? 'Si te quedó una duda, la resolvemos por WhatsApp.' : 'Guardamos los productos que elegiste.',
    `${titulo(d.segundo ? '¿Te quedó alguna duda?' : 'Guardamos tu carrito')}
${parrafo(d.segundo
    ? hola(d.nombre, 'tus productos siguen disponibles. Si dudás con las medidas, la cantidad o el envío, escribinos y lo vemos juntos.')
    : hola(d.nombre, 'dejaste estos productos sin comprar. Podés seguir desde donde quedaste.'))}
${boton('Terminar mi compra', esc(conMarca(d.urlCarrito, campana)))}
${subtitulo('Tu carrito')}
${productos(d.productos, campana)}
${tablaFilas(fila('Total de productos', pesos(total), { fuerte: true }) + (d.contado < total ? fila('Con transferencia o efectivo', pesos(d.contado)) : ''))}
${d.segundo ? boton('Consultar por WhatsApp', esc(waLink('Hola Samaco! Dejé una compra sin terminar en la web y tengo una consulta.')), color.primario) : ''}
${notaSuave('Los precios y el stock son los de hoy y pueden cambiar. El envío se calcula al finalizar la compra.')}`,
    'Te escribimos porque empezaste una compra en nuestra tienda.', d.urlBaja);
}

export function mailOpinion(d: { nombre: string; pedido: string; urlResena: string; urlBaja: string }): Contenido {
  return armar('¿Cómo te fue con tu compra?', 'Tu opinión nos ayuda a mejorar.',
    `${titulo('¿Cómo te fue con tu compra?')}
${parrafo(hola(d.nombre, `gracias por elegirnos para tu pedido ${esc(d.pedido)}. Nos gustaría saber cómo fue tu experiencia: te lleva un minuto y ayuda a otros clientes.`))}
${boton('Dejar mi opinión', esc(d.urlResena))}
${caja(`<strong>¿Hubo algún problema?</strong> Escribinos antes y lo resolvemos: <a href="${esc(waLink(`Hola Samaco! Tuve un problema con mi pedido ${d.pedido}.`))}" style="color:${color.primario};font-weight:bold;">contarlo por WhatsApp</a>.`)}`,
    'Te escribimos por tu compra en Samaco.', d.urlBaja);
}

export function mailExtranamos(d: { nombre: string; productos: ProductoMail[]; urlBaja: string }): Contenido {
  const campana = 'te-extranamos';
  return armar(d.nombre ? `${d.nombre}, te extrañamos` : 'Te extrañamos', '¿Seguís con la obra? Mirá lo que tenemos.',
    `${titulo('Hace rato que no te vemos')}
${parrafo(hola(d.nombre, '¿seguís con la obra o estás por empezar otra? Estamos para ayudarte con los materiales.'))}
${caja(`<strong>15% OFF</strong> pagando con transferencia o efectivo.<br><strong>Cuotas</strong> con todas las tarjetas adheridas.<br><strong>Envío gratis hasta ${KM_SIN_CARGO} km</strong> en compras desde ${pesos(ENVIO_SIN_CARGO_DESDE)}.`)}
${boton('Ver la tienda', conMarca(`${SITIO}/categorias`, campana))}
${d.productos.length ? `${subtitulo('Para tu próxima compra')}${productos(d.productos, campana)}` : ''}`,
    'Recibís este mail porque aceptaste recibir novedades de Samaco.', d.urlBaja);
}

export const mailSolicitud = (d: { codigo: string; tipo: string; pedido: string; nombre: string }): Contenido => armar(
  `Recibimos tu solicitud ${d.codigo}`, `Pedido ${d.pedido}. Guardá este código.`,
  `${titulo('Recibimos tu solicitud')}
${parrafo(hola(d.nombre, `registramos tu solicitud por el pedido ${d.pedido}: ${esc(d.tipo)}.`))}
${parrafo(`Tu código es <strong>${d.codigo}</strong>. Te contactamos para darte una respuesta.`)}`,
  'Te escribimos porque lo pediste en nuestra tienda.');

export const mailSolicitudInterna = (d: { codigo: string; tipo: string; pedido: string; nombre: string; contacto: string; mensaje: string }): Contenido => armar(
  `Postventa ${d.codigo}: ${d.tipo}`, `${d.nombre} · ${d.pedido}`,
  `${titulo('Nueva solicitud de postventa')}
${parrafo([['Código', d.codigo], ['Motivo', d.tipo], ['Pedido', d.pedido], ['Nombre', d.nombre], ['Contacto', d.contacto], ['Mensaje', d.mensaje || '—']]
    .map(([k, v]) => `<strong>${k}:</strong> ${esc(v).replace(/\n/g, '<br>')}`).join('<br>'))}
${parrafo('Está en Shopify → Contenido → Metaobjetos → Solicitud de postventa.')}`,
  'Aviso interno de la tienda.');
