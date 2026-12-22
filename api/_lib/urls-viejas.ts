// Direcciones de la web vieja (WooCommerce en samacoonline.com.ar y www.samaco.com.ar) → su equivalente nuevo, con 301.
// Google y los links compartidos siguen apuntando a /producto/<slug>/ y /categoria-producto/<slug>/, que ya no existen.
//
// Producto: primero la tabla exacta (slug viejo → código de PalJet, de cruce-wordpress.xlsx); si el slug no está, el
// producto con más palabras en común. Con el código se busca el producto publicado en Shopify; si no está publicado
// (o el parecido es flojo), va a su categoría. Si no se parece a nada, a la búsqueda con esas palabras. Nunca a la home.
import { DATOS } from './urls-viejas-datos.js';

const DOMINIO = process.env.VITE_SHOPIFY_STORE_DOMAIN;
const TOKEN = process.env.VITE_SHOPIFY_STOREFRONT_TOKEN;
const API = process.env.VITE_SHOPIFY_API_VERSION ?? '2025-07';
const conShopify = Boolean(DOMINIO && TOKEN) && process.env.VITE_COMMERCE_PROVIDER !== 'mock';

/** Páginas fijas de WooCommerce. */
const FIJAS: Record<string, string> = {
  '/tienda': '/categorias', '/shop': '/categorias', '/productos': '/categorias', '/categoria-producto': '/categorias',
  '/carrito': '/?carrito', '/cart': '/?carrito', '/finalizar-compra': '/?carrito', '/checkout': '/?carrito',
  '/mi-cuenta': '/cuenta', '/my-account': '/cuenta', '/lista-de-deseos': '/favoritos', '/wishlist': '/favoritos',
  '/categoria-producto/ceramicos': '/categorias/ceramicas', '/trabaja-con-nosotros': '/ayuda',
};

const VACIAS = new Set(['de', 'para', 'con', 'x', 'y', 'la', 'el', 'en', 'por', 'a', 'c', 'p', 's', 'cj', 'caja', 'mt', 'mts', '1ra', '2da', '1era']);

/** Palabras comparables: sin acentos ni puntos (30.1 = 301, como en los slugs viejos) y sin palabras vacías. */
const palabras = (t: string) => new Set(
  t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\./g, '')
    .split(/[^a-z0-9]+/).filter(p => p && !VACIAS.has(p)),
);

let indice: Set<string>[] | null = null;

/** El producto con más palabras del slug en común (proporción sobre las del slug). Empate: el de nombre más corto. */
function parecido(slug: string): { item: [string, string, string]; puntaje: number } | null {
  const a = palabras(slug);
  if (!a.size) return null;
  indice ??= DATOS.items.map(i => palabras(i[2]));
  let mejor = -1, puntaje = 0;
  indice.forEach((b, i) => {
    let comunes = 0;
    for (const p of a) if (b.has(p)) comunes++;
    const s = comunes / a.size;
    if (s > puntaje || (s === puntaje && mejor >= 0 && s > 0 && b.size < indice![mejor].size)) { mejor = i; puntaje = s; }
  });
  return mejor < 0 || !puntaje ? null : { item: DATOS.items[mejor], puntaje };
}

// Código → handle de los productos publicados. Se guarda unos minutos: solo se consulta cuando llega una URL vieja.
let publicados: { hasta: number; porCodigo: Map<string, string> } | null = null;

async function handlePublicado(codigo: string): Promise<string | null> {
  if (!conShopify) return null;
  if (!publicados || publicados.hasta < Date.now()) {
    const porCodigo = new Map<string, string>();
    let cursor: string | null = null;
    do {
      const res = await fetch(`https://${DOMINIO}/api/${API}/graphql.json`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Shopify-Storefront-Access-Token': TOKEN! },
        body: JSON.stringify({
          query: 'query($c:String){products(first:250,after:$c){pageInfo{hasNextPage endCursor} nodes{handle variants(first:1){nodes{sku}}}}}',
          variables: { c: cursor },
        }),
      });
      const json = await res.json() as { data?: { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: { handle: string; variants: { nodes: { sku: string | null }[] } }[] } } };
      const p = json.data?.products;
      if (!res.ok || !p) throw new Error(`Storefront ${res.status}`);
      for (const n of p.nodes) { const sku = n.variants.nodes[0]?.sku; if (sku) porCodigo.set(sku, n.handle); }
      cursor = p.pageInfo.hasNextPage ? p.pageInfo.endCursor : null;
    } while (cursor);
    publicados = { hasta: Date.now() + 10 * 60_000, porCodigo };
  }
  return publicados.porCodigo.get(codigo) ?? null;
}

const busqueda = (slug: string) => `/buscar?q=${encodeURIComponent([...palabras(slug)].join(' '))}`;

/** Categoría del menú más parecida a un slug viejo de categoría (ej. "porcelanatos-y-ceramicos"). */
function categoria(slug: string): string {
  const a = palabras(slug);
  let mejor = '', puntaje = 0;
  for (const [handle, titulo] of DATOS.categorias) {
    const b = palabras(`${handle} ${titulo}`);
    let comunes = 0;
    for (const p of a) if (b.has(p) || b.has(p.replace(/s$/, '')) || b.has(`${p}s`)) comunes++;
    const s = comunes / Math.max(a.size, 1);
    if (s > puntaje) { mejor = handle; puntaje = s; }
  }
  return puntaje >= 0.5 ? `/categorias/${mejor}` : '/categorias';
}

/** Dirección nueva para una URL de la web vieja, o null si no es de la web vieja. `pathname` sin barra final. */
export async function redireccionVieja(pathname: string): Promise<string | null> {
  const ruta = pathname.toLowerCase();
  if (FIJAS[ruta]) return FIJAS[ruta];

  const cat = ruta.match(/^\/(?:categoria-producto|product-category)\/(.+)$/);
  // Subcategoría vieja (/categoria-producto/pisos/porcelanatos): manda la última parte.
  if (cat) return categoria(decodeURIComponent(cat[1]).split('/').pop()!);

  const prod = ruta.match(/^\/(?:producto|product)\/([^/]+)/);
  if (!prod) return null;
  const slug = decodeURIComponent(prod[1]);
  const exacto = DATOS.slugs[slug];
  const hallado = exacto !== undefined ? { item: DATOS.items[exacto], puntaje: 1 } : parecido(slug);
  if (!hallado || hallado.puntaje < 0.4) return busqueda(slug);
  const [codigo, categoriaRespaldo] = hallado.item;
  if (hallado.puntaje >= 0.75) {
    try {
      const handle = await handlePublicado(codigo);
      if (handle) return `/productos/${handle}`;
    } catch (e) {
      console.error('[urls-viejas]', slug, e);
    }
  }
  return categoriaRespaldo ? `/categorias/${categoriaRespaldo}` : busqueda(slug);
}
