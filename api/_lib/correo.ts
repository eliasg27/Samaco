// Envío de mails con la cuenta de Gmail de Samaco. Sin estas dos variables no se manda ni se guarda nada:
//   GMAIL_USUARIO   ecommercesamaco@gmail.com
//   GMAIL_CLAVE     contraseña de aplicación de esa cuenta (myaccount.google.com/apppasswords), no la contraseña normal
// CORREO_SMTP=localhost:2525 desvía todo a un servidor de prueba.
import { createTransport, type Transporter } from 'nodemailer';

export const correoListo = () => Boolean(process.env.GMAIL_USUARIO && process.env.GMAIL_CLAVE);

let transporte: Transporter | null = null;
function conexion(): Transporter {
  const [host, port] = (process.env.CORREO_SMTP ?? '').split(':');
  transporte ??= host
    ? createTransport({ host, port: Number(port), secure: false, ignoreTLS: true })
    : createTransport({ service: 'gmail', auth: { user: process.env.GMAIL_USUARIO, pass: process.env.GMAIL_CLAVE!.replace(/\s/g, '') } });
  return transporte;
}

export const probarConexion = async () => { await conexion().verify(); };

export interface Mail { para: string; asunto: string; html: string; texto: string; /** Solo en los que no son de una compra. */ urlBaja?: string }

export async function enviar(m: Mail): Promise<void> {
  await conexion().sendMail({
    from: { name: 'Samaco', address: process.env.GMAIL_USUARIO! },
    to: m.para,
    subject: m.asunto, html: m.html, text: m.texto,
    // Botón "Cancelar suscripción" de Gmail y otros.
    ...(m.urlBaja && { headers: { 'List-Unsubscribe': `<${m.urlBaja}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } }),
  });
}
