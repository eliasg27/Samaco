// GET /sitemap.xml (vercel.json → /api/sitemap) — todas las páginas indexables del sitio, con el dominio del pedido.
// Páginas fijas + categorías del menú "Categorías sitio" (y sus subcategorías) + todos los productos.
// Sale de Shopify (Storefront API) o, sin credenciales, de los datos de ejemplo, con el mismo criterio que el front.
import { agruparMarcas } from '../src/lib/marcas.js';
import { slugify } from '../src/lib/slug.js';
import { CATEGORIES, PRODUCTS } from '../src/services/mock-data.js';

const DOMINIO = process.env.VITE_SHOPIFY_STORE_DOMAIN;
const TOKEN = process.env.VITE_SHOPIFY_STOREFRONT_TOKEN;
const API = process.env.VITE_SHOPIFY_API_VERSION ?? '2025-07';
const MENU = process.env.VITE_SHOPIFY_MENU_HANDLE ?? 'categorias-sitio';
// Mismo criterio que src/services/index.ts.
const conShopify = Boolean(DOMINIO && TOKEN) && process.env.VITE_COMMERCE_PROVIDER !== 'mock';

const FIJAS = ['/', '/categorias', '/marcas', '/financiacion', '/sucursales', '/calculadora', '/ayuda', '/arrepentimiento', '/privacidad', '/terminos', '/CPS', '/CPS/registro'];

interface Url { ruta: string; lastmod?: string }

async function storefront<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`https://${DOMINIO}/api/${API}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Storefront-Access-Token': TOKEN! },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json() as { data?: T; errors?: unknown };
  if (!res.ok || json.errors) throw new Error(`Storefront ${res.status}`);
  return json.data as T;
}

interface ItemMenu { resource: { handle?: string; products?: { nodes: unknown[] } } | null; items?: ItemMenu[] }

async function categoriasShopify(): Promise<string[]> {
  const q = `query($m: String!) { menu(handle: $m) { items {
    resource { ...C } items { resource { ...C } } } } }
    fragment C on Collection { handle products(first: 1) { nodes { id } } }`;
  const menu = (await storefront<{ menu: { items: ItemMenu[] } | null }>(q, { m: MENU })).menu
    ?? (MENU !== 'main-menu' ? (await storefront<{ menu: { items: ItemMenu[] } | null }>(q, { m: 'main-menu' })).menu : null);
  // Igual que el sitio: las categorías sin productos activos no se muestran.
  const handles = (menu?.items ?? []).flatMap(i => [i, ...(i.items ?? [])])
    .map(i => (i.resource?.products?.nodes.length ? i.resource.handle : undefined));
  return [...new Set(handles.filter((h): h is string => Boolean(h)))];
}

/** Productos y las marcas que tienen (mismas URLs que la sección Marcas del sitio). */
async function productosShopify(): Promise<Url[]> {
  const urls: Url[] = [];
  const vendors: string[] = [];
  let after: string | null = null;
  // Tope de seguridad: 40 páginas de 250 = 10.000 productos.
  for (let pagina = 0; pagina < 40; pagina++) {
    const { products } = await storefront<{ products: {
      nodes: { handle: string; updatedAt: string; vendor: string }[]; pageInfo: { hasNextPage: boolean; endCursor: string | null };
    } }>(`query($after: String) { products(first: 250, after: $after) {
        nodes { handle updatedAt vendor } pageInfo { hasNextPage endCursor } } }`, { after });
    urls.push(...products.nodes.map(p => ({ ruta: `/productos/${p.handle}`, lastmod: p.updatedAt })));
    vendors.push(...products.nodes.map(p => p.vendor));
    if (!products.pageInfo.hasNextPage) break;
    after = products.pageInfo.endCursor;
  }
  return [...agruparMarcas(vendors).map(m => ({ ruta: `/marcas/${m.id}` })), ...urls];
}

function deEjemplo(): Url[] {
  const subcategorias = [...new Set(PRODUCTS.filter(p => p.subcategory).map(p => slugify(p.subcategory!)))];
  return [
    ...CATEGORIES.map(c => ({ ruta: `/categorias/${c.id}` })),
    ...subcategorias.map(h => ({ ruta: `/categorias/${h}` })),
    ...agruparMarcas(PRODUCTS.map(p => p.brand)).map(m => ({ ruta: `/marcas/${m.id}` })),
    ...PRODUCTS.map(p => ({ ruta: `/productos/${p.handle ?? slugify(p.name)}` })),
  ];
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function GET(request: Request) {
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? new URL(request.url).host;
  const proto = request.headers.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  const origen = `${proto}://${host}`;

  let dinamicas: Url[];
  try {
    dinamicas = conShopify
      ? [...(await categoriasShopify()).map(h => ({ ruta: `/categorias/${h}` })), ...(await productosShopify())]
      : deEjemplo();
  } catch (e) {
    // Si Shopify no responde, al menos las páginas fijas; no se cachea para reintentar pronto.
    console.error('[sitemap]', e);
    dinamicas = [];
  }

  const urls = [...FIJAS.map(ruta => ({ ruta } as Url)), ...dinamicas];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${esc(origen + u.ruta)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`;
  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': dinamicas.length ? 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400' : 'no-store',
    },
  });
}
