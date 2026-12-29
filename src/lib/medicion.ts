// Medición: Google Tag Manager (Analytics GA4, propiedad "Samaco E-commerce"), etiqueta de Google Ads y píxel de Meta.
// Van en el código y no pegados en index.html porque la política de seguridad de vercel.json no permite scripts sueltos.
// Si se suma otro servicio de medición, hay que habilitar sus dominios ahí.
//
// Páginas vistas: ninguna a mano. GA4 (desde Tag Manager), Google Ads y Meta detectan solos la navegación sin recarga;
// si se mandaran también acá se contarían dos veces.
// Datos personales: ningún evento lleva nombre, email, teléfono ni DNI, y las etiquetas no se cargan mientras la
// dirección tenga datos del pago (/pagar/resultado?p=, que la página saca enseguida) o el código del login (/CPS/acceso).
import type { Product } from '../types';

const GTM = 'GTM-TRWCV5FG';
const ADS = 'AW-16929487827';
const GA4 = 'G-VT16FTSM20';
const PIXEL_META = '1695489058915087';
/** Solo se mide el sitio real: ni local ni previews. */
const DOMINIO = 'www.samaco.com.ar';

type Fbq = ((...args: unknown[]) => void) & { queue: unknown[][]; callMethod?: (...a: unknown[]) => void; loaded?: boolean; version?: string; push?: unknown };

declare global {
  interface Window { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void; fbq?: Fbq; _fbq?: Fbq }
}

const enSitio = () => window.location.hostname === DOMINIO;
/** En local o en un preview: `localStorage.samaco_medicion = '1'` muestra en la consola los eventos que se mandarían. */
const depurar = () => { try { return localStorage.getItem('samaco_medicion') === '1'; } catch { return false; } };

// Una sola función gtag y un solo dataLayer, globales (los usa también Tag Manager). gtag necesita `arguments`.
function gtag(..._: unknown[]) {
  (window.dataLayer ??= []).push(arguments);
}

function cargarScript(src: string) {
  const s = document.createElement('script');
  s.async = true;
  s.src = src;
  document.head.append(s);
}

/** Lo mismo que el código oficial del píxel, sin script suelto. Cuenta la primera página. */
function cargarMeta() {
  const fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args); else fbq.queue.push(args);
  } as Fbq;
  fbq.queue = [];
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = '2.0';
  window.fbq = window._fbq = fbq;
  cargarScript('https://connect.facebook.net/en_US/fbevents.js');
  fbq('init', PIXEL_META);
  fbq('track', 'PageView');
}

let cargada = false;
/** Eventos que llegan antes de que carguen las etiquetas (p. ej. la compra en la página del resultado). */
const pendientes: (() => void)[] = [];

/** Se llama en cada cambio de página: la primera vez carga las etiquetas. */
export function medirPagina(pathname: string) {
  if (cargada || !enSitio()) return;
  // /CPS/acceso es la vuelta del login de Shopify: trae el código de ingreso en la URL y redirige enseguida.
  if (/\/acceso\/?$/i.test(pathname)) return;
  if (/^\/pagar/i.test(pathname) && new URLSearchParams(window.location.search).has('p')) return;
  cargada = true;
  window.gtag = gtag;
  gtag('js', new Date());
  gtag('config', ADS);
  cargarScript(`https://www.googletagmanager.com/gtag/js?id=${ADS}`);
  // Tag Manager: el contenedor ya trae la etiqueta de GA4 (que mide las páginas, también sin recarga).
  window.dataLayer!.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  cargarScript(`https://www.googletagmanager.com/gtm.js?id=${GTM}`);
  cargarMeta();
  pendientes.splice(0).forEach(f => f());
}

// Clic en un mail: Analytics solo toma los clics a otros sitios, así que el `mailto:` se manda a mano, sin la dirección.
document.addEventListener('click', (e) => {
  const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href^="mailto:"]') : null;
  if (!a) return;
  const datos = { send_to: GA4, link_id: a.id, page_location: window.location.href };
  if (depurar()) console.info('[medición]', 'mail_click', datos);
  if (enSitio() && cargada) window.gtag?.('event', 'mail_click', datos);
});

// ── Eventos de compra ──────────────────────────────────────────────────────

export type MedioPago = 'transferencia' | 'tarjeta' | 'efectivo';

/** Un renglón tal como lo piden GA4 y Meta. `price` es el de la unidad con el descuento que corresponda. */
export interface ItemMedido {
  item_id: string; item_name: string; item_brand: string; item_category: string; price: number; quantity: number;
}

const redondear = (n: number) => Math.round(n * 100) / 100;

/** item_id es el código del producto (SKU de PalJet), igual en todos los eventos. */
export const itemMedido = (p: Product, quantity: number, price = p.price): ItemMedido => ({
  item_id: p.sku || p.id, item_name: p.name, item_brand: p.brand, item_category: p.category, price: redondear(price), quantity,
});

const valorDe = (items: ItemMedido[]) => redondear(items.reduce((a, i) => a + i.price * i.quantity, 0));

/** Equivalentes de Meta. Los que no están van solo a Analytics. Meta sigue contando la compra al confirmar el pedido. */
const META: Record<string, string> = {
  view_item: 'ViewContent', add_to_cart: 'AddToCart', begin_checkout: 'InitiateCheckout', pedido_pendiente: 'Purchase',
};
type Evento = 'view_item' | 'add_to_cart' | 'begin_checkout' | 'add_shipping_info' | 'add_payment_info' | 'pedido_pendiente';

function enviar(evento: Evento, items: ItemMedido[], extra: Record<string, unknown> = {}) {
  if (!items.length) return;
  const value = valorDe(items);
  const ga = { send_to: GA4, currency: 'ARS', value, items, ...extra };
  const meta = {
    currency: 'ARS', value, content_type: 'product',
    content_ids: items.map(i => i.item_id),
    contents: items.map(i => ({ id: i.item_id, quantity: i.quantity, item_price: i.price })),
    num_items: items.reduce((a, i) => a + i.quantity, 0),
  };
  // El mismo id en el navegador y, si algún día se manda desde el servidor, Meta no lo cuenta dos veces.
  const idMeta = extra.transaction_id ? { eventID: `compra-${extra.transaction_id}` } : undefined;
  if (depurar()) console.info('[medición]', evento, ga, META[evento], meta);
  if (!enSitio()) return;
  const mandar = () => {
    window.gtag?.('event', evento, ga);
    if (META[evento]) window.fbq?.('track', META[evento], meta, idMeta);
  };
  if (cargada) mandar(); else pendientes.push(mandar);
}

export const medirVistaProducto = (p: Product) => enviar('view_item', [itemMedido(p, 1)]);
export const medirAgregarCarrito = (p: Product, cantidad: number) => enviar('add_to_cart', [itemMedido(p, cantidad)]);
export const medirInicioPago = (items: ItemMedido[]) => enviar('begin_checkout', items);
export const medirEntrega = (items: ItemMedido[], shipping_tier: 'retiro' | 'envio') => enviar('add_shipping_info', items, { shipping_tier });
export const medirMedioPago = (items: ItemMedido[], payment_type: MedioPago) => enviar('add_payment_info', items, { payment_type });

/**
 * La visita de Analytics, para guardarla en el pedido: la venta la manda el servidor cuando está pagada (api/_lib/analytics.ts).
 * Si la etiqueta no contesta (bloqueador), se leen sus cookies; si tampoco están, undefined y la compra sigue igual.
 */
export async function visitaAnalytics(): Promise<{ client_id: string; session_id?: string } | undefined> {
  if (!enSitio()) return undefined;
  const pedir = (campo: string) => new Promise<string | undefined>(ok => {
    setTimeout(() => ok(undefined), 800);
    try { window.gtag?.('get', GA4, campo, (v: unknown) => ok(v ? String(v) : undefined)); } catch { ok(undefined); }
  });
  const cookie = (nombre: string) => document.cookie.split('; ').find(c => c.startsWith(`${nombre}=`))?.slice(nombre.length + 1);
  const [c, s] = await Promise.all([pedir('client_id'), pedir('session_id')]);
  const client_id = c ?? cookie('_ga')?.match(/(\d+\.\d+)$/)?.[1];
  // GS1.1.<sesión>.… o GS2.1.s<sesión>$…
  const session_id = s ?? cookie(`_ga_${GA4.slice(2)}`)?.match(/^GS\d\.\d\.s?(\d+)/)?.[1];
  return client_id ? { client_id, ...(session_id ? { session_id } : {}) } : undefined;
}

// Pedido confirmado: los datos se guardan al ir a pagar (la página del resultado ya no tiene el carrito) y se miden una
// sola vez por número de pedido, aunque se recargue. En Analytics es `pedido_pendiente`, con cualquier medio de pago: la
// venta (`purchase`) la manda el servidor cuando el pedido está pagado en Shopify.
const COMPRA = 'samaco_compra_medir';
const MEDIDAS = 'samaco_compras_medidas';

export interface CompraMedida { items: ItemMedido[]; shipping: number; payment_type: MedioPago }

/** Antes de ir al pago: qué se está comprando, con el precio de cada producto según el medio elegido. */
export function guardarCompra(c: CompraMedida) {
  try { sessionStorage.setItem(COMPRA, JSON.stringify(c)); } catch { /* sin storage: no se mide la compra */ }
}

/** Con el pedido creado (tarjeta aprobada, o transferencia/efectivo confirmado). value = productos con descuento, sin envío. */
export function medirPedido(pedido: string) {
  if (!pedido) return;
  try {
    const medidas: string[] = JSON.parse(localStorage.getItem(MEDIDAS) ?? '[]');
    if (medidas.includes(pedido)) return;
    const c: CompraMedida | null = JSON.parse(sessionStorage.getItem(COMPRA) ?? 'null');
    if (!c?.items?.length) return;
    localStorage.setItem(MEDIDAS, JSON.stringify([...medidas, pedido].slice(-30)));
    sessionStorage.removeItem(COMPRA);
    enviar('pedido_pendiente', c.items, { transaction_id: pedido, shipping: redondear(c.shipping), payment_type: c.payment_type });
  } catch { /* storage bloqueado: sin medición antes que una compra doble */ }
}
