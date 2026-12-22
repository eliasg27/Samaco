// Mails del Círculo de Profesionales. Las altas ya llegan a Shopify, pero estos mails todavía no se envían:
// quedan listos para cuando se conecte el envío (ver emails/README.md).
// No prometer descuentos, eventos ni red de estudios hasta prenderlos en src/profesionales/disponible.ts.
// Los datos van como {{variable}} y los reemplaza quien envía el mail.

import { titulo, parrafo, notaSuave, subtitulo, boton, caja, fila, tablaFilas, color, layout, SITIO_CPS } from './layout.mjs';

export const plantillasCps = [
  {
    archivo: 'cps-invitacion.html',
    para: 'Miembros de la base actual, después de importarlos como aprobados (scripts/cps-importar.mjs)',
    asunto: '{{nombre}}, tu cuenta del Círculo de Profesionales ya está lista',
    preheader: 'Entrá con este mismo email, sin contraseña, y mirá tu credencial de socio.',
    variables: ['nombre', 'email'],
    cuerpo: `
${titulo('Hola {{nombre}}, tu cuenta ya está lista')}
${parrafo('El <strong>Círculo de Profesionales Samaco</strong> ahora tiene su lugar en nuestra tienda online. Como ya sos parte, creamos tu cuenta con los datos que nos habías dejado: no tenés que volver a registrarte.')}
${boton('Entrar a mi panel', `${SITIO_CPS}/CPS/ingresar`)}
${caja('<strong>Cómo entrar:</strong> tocá el botón, escribí este email (<strong>{{email}}</strong>) y poné el código que te llega al instante. No hace falta contraseña.')}
${subtitulo('Qué podés hacer hoy')}
${parrafo('• Ver tu credencial digital de socio.<br>• Revisar y completar tus datos.<br>• Pedir cotizaciones para tus obras por WhatsApp.')}
${subtitulo('Próximamente')}
${parrafo('Precios profesionales, eventos y capacitaciones, y la red de estudios del Círculo. Los vas a ver en tu panel a medida que se habiliten.')}
${notaSuave('Te escribimos porque te anotaste en el Círculo de Profesionales Samaco. Si no querés seguir siendo parte, avisanos por WhatsApp y damos de baja tus datos.')}`,
  },
  {
    archivo: 'cps-solicitud-recibida.html',
    para: 'Profesional, al enviar el formulario de alta',
    asunto: 'Recibimos tu solicitud al Círculo de Profesionales',
    preheader: 'Samaco va a revisar tus datos y te avisamos por mail.',
    variables: ['nombre', 'sede', 'sitio'],
    cuerpo: `
${titulo('¡Hola {{nombre}}! Recibimos tu solicitud')}
${parrafo('Gracias por querer formar parte del <strong>Círculo de Profesionales Samaco</strong>. El equipo de {{sede}} va a revisar tus datos y te avisamos por este medio cuando tu membresía esté aprobada.')}
${caja('Mientras tanto ya podés entrar a tu panel con tu email: te mandamos un código, sin contraseña. Tu credencial de socio se activa cuando se aprueba la membresía.')}
${boton('Entrar a mi panel', '{{sitio}}/CPS/panel')}
${notaSuave('Si no fuiste vos quien completó el formulario, ignorá este mail.')}`,
  },
  {
    archivo: 'cps-membresia-aprobada.html',
    para: 'Profesional, cuando Samaco aprueba la solicitud',
    asunto: '¡Bienvenido/a al Círculo de Profesionales Samaco!',
    preheader: 'Tu membresía está activa: ya tenés tu credencial de socio.',
    variables: ['nombre', 'numeroSocio', 'sede', 'asesorNombre', 'asesorWhatsapp', 'sitio'],
    cuerpo: `
${titulo('¡Tu membresía está activa, {{nombre}}!')}
${parrafo('Ya sos parte del <strong>Círculo de Profesionales Samaco</strong>. En tu panel tenés tu credencial de socio y podés pedir cotizaciones de obra. Próximamente sumamos precios profesionales, eventos y la red de estudios.')}
${caja(tablaFilas(`${fila('N.º de socio', '<strong>{{numeroSocio}}</strong>')}${fila('Sede', '{{sede}}')}`))}
${boton('Entrar a mi panel', '{{sitio}}/CPS/panel')}
${subtitulo('Tu asesor')}
${parrafo('{{asesorNombre}} te acompaña con cotizaciones de obra, pedidos grandes y entregas. <a href="https://wa.me/{{asesorWhatsapp}}" style="color:' + color.primario + ';font-weight:bold;">Escribile por WhatsApp</a>.')}`,
  },
  {
    archivo: 'cps-solicitud-no-aprobada.html',
    para: 'Profesional, si Samaco rechaza la solicitud',
    asunto: 'Sobre tu solicitud al Círculo de Profesionales',
    preheader: 'Necesitamos hablar con vos sobre tu solicitud.',
    variables: ['nombre', 'asesorWhatsapp'],
    cuerpo: `
${titulo('Hola {{nombre}}')}
${parrafo('Revisamos tu solicitud al Círculo de Profesionales y por ahora no pudimos aprobarla. Puede ser porque nos faltan datos de tu actividad profesional.')}
${parrafo('Si querés, escribinos y lo vemos juntos: muchas veces se resuelve con un dato más.')}
${boton('Hablar con un asesor', 'https://wa.me/{{asesorWhatsapp}}', color.primario)}`,
  },
  {
    archivo: 'cps-inscripcion-evento.html',
    para: 'Profesional, al inscribirse a un evento',
    asunto: 'Te inscribiste: {{eventoTitulo}}',
    preheader: '{{eventoFecha}} · {{eventoLugar}}',
    variables: ['nombre', 'eventoTitulo', 'eventoFecha', 'eventoLugar', 'sede', 'eventoUrl'],
    cuerpo: `
${titulo('¡Te esperamos, {{nombre}}!')}
${parrafo('Tu lugar en <strong>{{eventoTitulo}}</strong> está confirmado.')}
${caja(tablaFilas(`${fila('Cuándo', '<strong>{{eventoFecha}}</strong>')}${fila('Dónde', '{{eventoLugar}}')}${fila('Sede', '{{sede}}')}`))}
${boton('Ver el evento', '{{eventoUrl}}')}
${notaSuave('¿No vas a poder ir? Cancelá la inscripción desde tu panel así otro colega aprovecha el lugar.')}`,
  },
  {
    archivo: 'interno-cps-nueva-solicitud.html',
    para: 'Asesor/a de la sede elegida (aviso interno)',
    asunto: '[Círculo] Nueva solicitud: {{nombre}} {{apellido}} · {{profesion}}',
    preheader: 'Hay una solicitud nueva para revisar.',
    marca: 'interno',
    variables: ['nombre', 'apellido', 'profesion', 'email', 'telefono', 'matricula', 'estudio', 'zona', 'sede', 'comprasEnSamaco', 'comoNosConociste', 'fecha', 'urlAdmin'],
    cuerpo: `
${titulo('Nueva solicitud al Círculo')}
${parrafo('{{fecha}} · Sede elegida: <strong>{{sede}}</strong>')}
${caja(tablaFilas(`
  ${fila('Nombre', '<strong>{{nombre}} {{apellido}}</strong>')}
  ${fila('Especialidad', '{{profesion}}')}
  ${fila('Matrícula', '{{matricula}}')}
  ${fila('Estudio / empresa', '{{estudio}}')}
  ${fila('Zona de trabajo', '{{zona}}')}
  ${fila('¿Compra en Samaco?', '{{comprasEnSamaco}}')}
  ${fila('Cómo nos conoció', '{{comoNosConociste}}')}
  ${fila('Email', '<a href="mailto:{{email}}" style="color:' + color.primario + ';">{{email}}</a>')}
  ${fila('WhatsApp', '<a href="https://wa.me/{{telefono}}" style="color:' + color.primario + ';">{{telefono}}</a>')}
`))}
${boton('Revisar y aprobar', '{{urlAdmin}}', color.primario)}`,
  },
];

export const generarCps = (p) => layout({
  preheader: p.preheader,
  cuerpo: p.cuerpo,
  marca: p.marca ?? 'cps',
  sitio: SITIO_CPS,
});
