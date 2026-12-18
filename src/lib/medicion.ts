// Etiqueta de Google (gtag). Va en el código y no pegada en index.html porque la política de seguridad de vercel.json
// no permite scripts sueltos. Si se suma otro servicio de medición, hay que habilitar sus dominios ahí.
const ID = 'AW-16929487827';
/** Solo se mide el sitio real: ni local ni previews. */
const DOMINIO = 'www.samaco.com.ar';

declare global {
  interface Window { dataLayer?: unknown[] }
}

// gtag necesita el objeto `arguments`, no un array.
function gtag(..._: unknown[]) {
  (window.dataLayer ??= []).push(arguments);
}

let cargada = false;
let ultima = '';

/** Dirección que se informa: en el pago y la cuenta va sin parámetros, que llevan datos del pedido o del ingreso. */
const direccion = (pathname: string) =>
  window.location.origin + pathname + (/^\/(pagar|cuenta|cps)/i.test(pathname) ? '' : window.location.search);

/** Informa una página vista. La primera carga la etiqueta; las demás son navegación interna, sin recargar. */
export function medirPagina(pathname: string) {
  // /CPS/acceso es la vuelta del login de Shopify: trae el código de ingreso en la URL y redirige enseguida.
  if (window.location.hostname !== DOMINIO || /\/acceso\/?$/i.test(pathname) || pathname === ultima) return;
  // Última defensa: si los datos del pago siguen en la dirección, no se mide.
  if (/^\/pagar/i.test(pathname) && new URLSearchParams(window.location.search).has('p')) return;
  ultima = pathname;
  const pagina = { page_location: direccion(pathname), page_title: document.title };
  if (!cargada) {
    cargada = true;
    gtag('js', new Date());
    gtag('set', pagina);
    gtag('config', ID);
    const s = document.createElement('script');
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${ID}`;
    document.head.append(s);
    return;
  }
  // Sin 'page_view' a mano: la etiqueta ya detecta la navegación interna y se contaría doble.
  gtag('set', pagina);
}
