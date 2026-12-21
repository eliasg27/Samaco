// Política de privacidad (/privacidad) y Términos y condiciones (/terminos).
// Datos de la empresa: legajo impositivo 2026 (ARCA / Convenio Multilateral).
// Borrador del 21/12/2026: cualquier cambio lo tiene que aprobar Samaco.
import { EMAIL } from '../contacto.js';

// Si cambia algo de lo que hace el sitio (datos que se piden, proveedores, medición, envíos), actualizar acá.

export const EMPRESA = {
  nombre: 'Samaco S.A.',
  razonSocial: 'Samaco Sociedad Anónima Com. Ind. Construc. y Agr.',
  cuit: '30-55797504-3',
  domicilio: 'Remedios Escalada de San Martín 2197, Ciudad de Mendoza (5500), Mendoza, Argentina',
  email: EMAIL,
};

export const ACTUALIZADO = '21 de diciembre de 2026';

export interface Seccion { titulo: string; parrafos?: string[]; items?: string[] }

export const PRIVACIDAD: Seccion[] = [
  { titulo: 'Quién es responsable de tus datos', parrafos: [
    `${EMPRESA.razonSocial} (${EMPRESA.nombre}), CUIT ${EMPRESA.cuit}, con domicilio en ${EMPRESA.domicilio}, es responsable de los datos personales que se recaban en www.samaco.com.ar.`,
    `Para cualquier consulta sobre tus datos escribinos a ${EMPRESA.email}.`,
  ] },
  { titulo: 'Qué datos pedimos', items: [
    'Al comprar: nombre y apellido, email, teléfono, DNI (o CUIT, razón social y domicilio fiscal si pedís Factura A), la dirección de entrega si elegís envío y la sucursal si retirás.',
    'Al pagar con tarjeta: los datos de la tarjeta los carga y procesa Mobbex en su propia ventana. Samaco no los ve ni los guarda.',
    'Al ingresar a tu cuenta: tu email. El ingreso es con un código que te manda Shopify, sin contraseña.',
    'Si guardás favoritos, subís un comprobante de transferencia o hacés una solicitud de cambio, devolución, garantía o arrepentimiento: lo que cargues en ese momento.',
    'Si pedís el alta en el Círculo de Profesionales: especialidad, WhatsApp, zona de trabajo, matrícula (opcional) y si querés aparecer en el directorio de miembros.',
    'Al navegar: datos técnicos de tu visita (páginas vistas, productos, dispositivo y navegador), mediante cookies y herramientas similares. Ver "Cookies y medición".',
  ] },
  { titulo: 'Para qué los usamos', items: [
    'Procesar tu pedido: cobrarlo, facturarlo, prepararlo, entregarlo o tenerlo listo para retirar.',
    'Avisarte cómo va tu pedido y atender cambios, devoluciones, garantías y consultas.',
    'Mandarte mails relacionados con tu compra: si dejaste tu email al pagar y no terminaste la compra, un recordatorio; después de comprar, un pedido de opinión.',
    'Mandarte promociones, solo si aceptaste recibirlas. Todos los mails que no son de una compra tienen un link para darte de baja.',
    'Gestionar tu membresía en el Círculo de Profesionales.',
    'Medir cómo se usa el sitio, mejorarlo y medir nuestras campañas de publicidad.',
    'Cumplir obligaciones legales, impositivas y contables.',
  ] },
  { titulo: 'Con quién los compartimos', parrafos: [
    'No vendemos tus datos. Solo los compartimos con los proveedores que necesitamos para que el sitio funcione, y solo para eso:',
  ], items: [
    'Shopify: plataforma donde están el catálogo, los pedidos y las cuentas de clientes.',
    'Mobbex: procesa los pagos con tarjeta.',
    'Vercel: aloja el sitio.',
    'Google: envío de mails (Gmail), Google Analytics, Google Tag Manager y Google Ads.',
    'Meta (Facebook e Instagram): píxel de medición de publicidad.',
    'Organismos públicos, cuando la ley lo exija.',
  ] },
  { titulo: 'Cookies y medición', parrafos: [
    'El sitio guarda en tu navegador lo necesario para funcionar: el carrito, tus favoritos, la sesión de tu cuenta y los datos del formulario de pago mientras comprás.',
    'Además usamos Google Analytics, Google Ads y el píxel de Meta, que usan cookies para saber qué páginas se visitan, qué productos se agregan al carrito y qué compras se completan, y para mostrar publicidad de Samaco. A estas herramientas no les mandamos tu nombre, email, teléfono ni DNI.',
    'Podés borrar o bloquear las cookies desde la configuración de tu navegador. Si lo hacés, el sitio sigue funcionando, pero puede que pierdas el carrito o tengas que volver a ingresar.',
  ] },
  { titulo: 'Dónde se guardan y por cuánto tiempo', parrafos: [
    'Algunos de estos proveedores guardan los datos en servidores fuera de Argentina, con medidas de seguridad acordes a la Ley 25.326.',
    'Guardamos los datos de tus compras el tiempo que exigen las normas impositivas y contables. El resto, mientras tengas cuenta o sigan siendo necesarios para lo que los pediste.',
  ] },
  { titulo: 'Tus derechos', parrafos: [
    `Podés pedir ver, corregir, actualizar o borrar tus datos, y dejar de recibir mails, escribiendo a ${EMPRESA.email}. Te respondemos dentro de los plazos de la Ley 25.326.`,
    'El titular de los datos personales tiene la facultad de ejercer el derecho de acceso a los mismos en forma gratuita a intervalos no inferiores a seis meses, salvo que se acredite un interés legítimo al efecto conforme lo establecido en el artículo 14, inciso 3 de la Ley N° 25.326.',
    'La Agencia de Acceso a la Información Pública, en su carácter de Órgano de Control de la Ley N° 25.326, tiene la atribución de atender las denuncias y reclamos que interpongan quienes resulten afectados en sus derechos por incumplimiento de las normas vigentes en materia de protección de datos personales.',
  ] },
  { titulo: 'Seguridad', parrafos: [
    'El sitio funciona siempre con conexión segura (https). Los precios y el stock se controlan en nuestros servidores antes de cobrar, y los datos de tarjeta nunca pasan por Samaco.',
  ] },
  { titulo: 'Menores de edad', parrafos: [
    'Para comprar en el sitio tenés que ser mayor de 18 años.',
  ] },
  { titulo: 'Cambios en esta política', parrafos: [
    'Si cambiamos esta política, publicamos la versión nueva en esta página con su fecha.',
  ] },
];

export const TERMINOS: Seccion[] = [
  { titulo: 'Quiénes somos', parrafos: [
    `www.samaco.com.ar es la tienda online de ${EMPRESA.razonSocial} (${EMPRESA.nombre}), CUIT ${EMPRESA.cuit}, con domicilio en ${EMPRESA.domicilio}. Contacto: ${EMPRESA.email}.`,
    'Al usar el sitio o comprar en él aceptás estos términos y la Política de privacidad.',
  ] },
  { titulo: 'Productos, fotos y stock', items: [
    'Las fotos son ilustrativas: el color y la textura pueden variar según la pantalla y el lote de fabricación, sobre todo en cerámicos, porcelanatos y revestimientos.',
    'El stock que muestra el sitio se actualiza todo el tiempo y se vuelve a controlar antes de cobrar.',
    'Si un producto se agota mientras pagás, te contactamos para ofrecerte otro equivalente, esperar la reposición o devolverte lo que pagaste por ese producto.',
  ] },
  { titulo: 'Precios', items: [
    'Los precios están en pesos argentinos e incluyen IVA. El precio sin impuestos nacionales se informa según la Ley 27.743.',
    'Rige el precio que ves al confirmar la compra. Los precios y las promociones pueden cambiar sin aviso para compras futuras.',
    'Pagando con transferencia bancaria, o en efectivo al retirar en sucursal, tenés 15% OFF sobre el precio de lista de los productos. El descuento no se aplica al costo de envío.',
    'Con tarjeta se paga el precio de lista. Las cuotas, descuentos e intereses de cada plan son los vigentes en Financiación y se muestran antes de pagar.',
    'Cerámicos y porcelanatos tienen precio por m² y se venden por caja entera. La calculadora redondea hacia arriba a cajas completas.',
  ] },
  { titulo: 'Cómo pagar', items: [
    'Tarjeta de débito o crédito: el pago lo procesa Mobbex. El pedido se confirma cuando el pago queda aprobado.',
    'Transferencia bancaria: al confirmar el pedido te mostramos los datos de la cuenta. El pedido queda pendiente hasta que se acredita la transferencia. Podés subir el comprobante desde Mi cuenta para agilizarlo.',
    'Efectivo: solo con retiro en sucursal, al retirar.',
  ] },
  { titulo: 'Entrega', items: [
    'Retiro en sucursal: elegís la sucursal al comprar y te avisamos cuando el pedido está listo. Para retirar, presentá el número de pedido y tu DNI.',
    'Envío a domicilio: solo dentro de la provincia de Mendoza. El costo se calcula según la dirección y el monto de la compra y se muestra antes de pagar. Lo despachamos dentro de las 48 hs de la compra; si pagás por transferencia, desde que se acredita el pago.',
    'Al recibir el pedido revisalo. Si algo llegó dañado o falta algo, avisanos cuanto antes y no lo instales.',
  ] },
  { titulo: 'Facturación', parrafos: [
    'Facturamos como consumidor final con tu DNI, o con Factura A si cargás CUIT, razón social y domicilio fiscal. La factura se emite con los datos que cargaste al comprar: revisalos antes de confirmar.',
  ] },
  { titulo: 'Cambios, devoluciones, garantía y arrepentimiento', parrafos: [
    'Tenés 10 días corridos desde que recibís el producto para arrepentirte de una compra hecha en la web, sin costo y sin explicar el motivo, desde el Botón de arrepentimiento.',
    'Cambios, devoluciones, productos dañados y garantía: están explicados en Cambios, devoluciones y garantía, donde también podés hacer tu solicitud.',
  ] },
  { titulo: 'Tu cuenta', parrafos: [
    'Ingresás con tu email y un código que te manda Shopify. Sos responsable de lo que se haga con tu cuenta: no compartas los códigos que te llegan.',
  ] },
  { titulo: 'Círculo de Profesionales', parrafos: [
    'El Círculo es un programa de Samaco para profesionales de la construcción. Samaco revisa cada solicitud y puede aprobarla o no. Los beneficios para miembros tienen sus propias condiciones, que se informan en cada caso.',
  ] },
  { titulo: 'Propiedad intelectual', parrafos: [
    'Los textos, diseños, fotos propias, logos y marcas del sitio pertenecen a Samaco o a sus respectivos dueños. No se pueden copiar ni usar sin autorización.',
  ] },
  { titulo: 'Ley aplicable', parrafos: [
    'Estos términos se rigen por las leyes de la República Argentina, incluida la Ley 24.240 de Defensa del Consumidor. Si tenés un reclamo, escribinos primero: lo resolvemos juntos. También podés acudir a Defensa del Consumidor.',
  ] },
];
