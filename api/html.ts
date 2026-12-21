// GET /api/html?ruta=/productos/… — la página del sitio, armada para buscadores y redes.
//
// El sitio es una SPA: sin esto, toda URL devuelve el mismo index.html (mismo título y descripción) y
// WhatsApp/Facebook o un buscador que no ejecuta JavaScript no ven nada propio de cada página.
// vercel.json manda acá toda URL que no sea un archivo ni /api. Se toma el index.html del build y se le
// agregan título, descripción, canonical, Open Graph y datos estructurados (JSON-LD) según la ruta.
// Productos y categorías salen de Shopify (Storefront API) o, sin credenciales, de los datos de ejemplo,
// igual que el front. Una ruta que no existe responde 404.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseRoute } from '../src/routes.js';
import { m2PorCaja, precioCaja } from '../src/lib/caja.js';
import { agruparMarcas } from '../src/lib/marcas.js';
import { slugify } from '../src/lib/slug.js';
import { CATEGORIES, PRODUCTS } from '../src/services/mock-data.js';
import { EVENTOS } from '../src/profesionales/mock-data.js';
import { redireccionVieja } from './_lib/urls-viejas.js';

const NOMBRE = 'Samaco';
const TITULO_HOME = 'Samaco - Materiales de Construcción | Mendoza';
const DESCRIPCION_HOME = 'Samaco - Materiales de construcción y hogar en Mendoza. Cemento, hierro, pinturas, sanitarios y más. Cuotas sin interés y 15% OFF con transferencia.';

interface Meta {
  status: number;
  titulo: string;
  descripcion: string;
  imagen?: string;
  /** false = noindex (búsquedas, panel privado, 404). */
  indexar: boolean;
  tipo?: 'website' | 'product';
  jsonLd?: object[];
}

// ── Datos ───────────────────────────────────────────────────────────────────

const DOMINIO = process.env.VITE_SHOPIFY_STORE_DOMAIN;
const TOKEN = process.env.VITE_SHOPIFY_STOREFRONT_TOKEN;
const API = process.env.VITE_SHOPIFY_API_VERSION ?? '2025-07';
// Mismo criterio que src/services/index.ts.
const conShopify = Boolean(DOMINIO && TOKEN) && process.env.VITE_COMMERCE_PROVIDER !== 'mock';

async function storefront<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://${DOMINIO}/api/${API}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Storefront-Access-Token': TOKEN! },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json() as { data?: T; errors?: unknown };
  if (!res.ok || json.errors) throw new Error(`Storefront ${res.status}`);
  return json.data as T;
}

interface DatosProducto {
  nombre: string; descripcion: string; imagen?: string; marca: string; sku: string; precio: number; disponible: boolean;
  /** Producto interno de prueba (tag `prueba`): la ficha anda pero no se indexa. */
  prueba?: boolean;
}

async function producto(handle: string): Promise<DatosProducto | null> {
  if (!conShopify) {
    const p = PRODUCTS.find(x => (x.handle ?? slugify(x.name)) === handle);
    return p ? { nombre: p.name, descripcion: p.description, imagen: p.image, marca: p.brand, sku: p.sku, precio: p.price, disponible: p.stock } : null;
  }
  const { product: p } = await storefront<{ product: {
    title: string; description: string; vendor: string; availableForSale: boolean; tags: string[];
    seo: { title: string | null; description: string | null };
    featuredImage: { url: string } | null;
    variants: { nodes: { sku: string | null; price: { amount: string } }[] };
    caja: { value: string } | null;
  } | null }>(`query($h: String!) { product(handle: $h) {
      title description vendor availableForSale tags seo { title description } featuredImage { url }
      caja: metafield(namespace: "samaco", key: "m2_por_caja") { value }
      variants(first: 1) { nodes { sku price { amount } } } } }`, { h: handle });
  if (!p) return null;
  return {
    nombre: p.seo.title || p.title, descripcion: p.seo.description || p.description, imagen: p.featuredImage?.url,
    marca: p.vendor, sku: p.variants.nodes[0]?.sku ?? '', precio: precioCaja(Number(p.variants.nodes[0]?.price.amount ?? 0), m2PorCaja(p.title, p.caja?.value) ?? 1),
    disponible: p.availableForSale, prueba: p.tags.includes('prueba'),
  };
}

async function categoria(handle: string): Promise<{ nombre: string; descripcion: string; imagen?: string } | null> {
  if (!conShopify) {
    const c = CATEGORIES.find(x => x.id === handle);
    if (c) return { nombre: c.name, descripcion: c.description, imagen: c.image };
    const sub = PRODUCTS.find(p => p.subcategory && slugify(p.subcategory) === handle);
    return sub ? { nombre: sub.subcategory!, descripcion: `${sub.subcategory} — ${sub.category}` } : null;
  }
  const { collection: c } = await storefront<{ collection: {
    title: string; description: string; seo: { title: string | null; description: string | null }; image: { url: string } | null;
  } | null }>(`query($h: String!) { collection(handle: $h) { title description seo { title description } image { url } } }`, { h: handle });
  return c ? { nombre: c.seo.title || c.title, descripcion: c.seo.description || c.description, imagen: c.image?.url } : null;
}

async function marca(id: string): Promise<string | null> {
  const vendors: string[] = conShopify ? [] : PRODUCTS.map(p => p.brand);
  let after: string | null = null;
  for (let pagina = 0; conShopify && pagina < 40; pagina++) {
    const { products }: { products: { nodes: { vendor: string }[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } =
      await storefront('query($after: String) { products(first: 250, after: $after) { nodes { vendor } pageInfo { hasNextPage endCursor } } }', { after });
    vendors.push(...products.nodes.map(p => p.vendor));
    if (!products.pageInfo.hasNextPage) break;
    after = products.pageInfo.endCursor;
  }
  return agruparMarcas(vendors).find(m => m.id === id)?.nombre ?? null;
}

// ── Meta por ruta ───────────────────────────────────────────────────────────

const recortar = (t: string, max = 158) => {
  const limpio = t.replace(/\s+/g, ' ').trim();
  return limpio.length <= max ? limpio : `${limpio.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
};
const pesos = (n: number) => `$${n.toLocaleString('es-AR')}`;

async function metaDe(pathname: string, origen: string): Promise<Meta> {
  const ruta = parseRoute(pathname);
  const pagina = (titulo: string, descripcion: string, indexar = true): Meta =>
    ({ status: 200, titulo: `${titulo} | ${NOMBRE}`, descripcion, indexar });

  switch (ruta.view) {
    case 'home':
      return {
        status: 200, titulo: TITULO_HOME, descripcion: DESCRIPCION_HOME, indexar: true,
        jsonLd: [
          { '@context': 'https://schema.org', '@type': 'Organization', name: NOMBRE, url: origen, logo: `${origen}/logo-samaco.png` },
          {
            '@context': 'https://schema.org', '@type': 'WebSite', name: NOMBRE, url: origen,
            potentialAction: { '@type': 'SearchAction', target: `${origen}/buscar?q={search_term_string}`, 'query-input': 'required name=search_term_string' },
          },
        ],
      };

    case 'product': {
      const p = await producto(ruta.handle);
      if (!p) return noEncontrada();
      const descripcion = recortar(p.descripcion || `${p.nombre}${p.marca ? ` de ${p.marca}` : ''} en Samaco Mendoza.`)
        + (p.precio ? ` Precio ${pesos(p.precio)}.` : '');
      return {
        status: 200, titulo: `${p.nombre} | ${NOMBRE}`, descripcion: recortar(descripcion, 200), imagen: p.imagen, indexar: !p.prueba, tipo: 'product',
        jsonLd: [{
          '@context': 'https://schema.org', '@type': 'Product', name: p.nombre, description: recortar(p.descripcion, 500) || undefined,
          image: p.imagen, sku: p.sku || undefined, ...(p.marca ? { brand: { '@type': 'Brand', name: p.marca } } : {}),
          offers: {
            '@type': 'Offer', url: `${origen}${pathname}`, priceCurrency: 'ARS', price: p.precio,
            availability: p.disponible ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
            seller: { '@type': 'Organization', name: NOMBRE },
          },
        }],
      };
    }

    case 'category': {
      if (!ruta.handle) return pagina('Catálogo de materiales de construcción', 'Todos los materiales de construcción y hogar de Samaco en Mendoza: obra gruesa, pinturas, instalaciones, pisos, grifería y sanitarios.');
      const c = await categoria(ruta.handle);
      if (!c) return noEncontrada();
      return { ...pagina(`${c.nombre} en Mendoza`, recortar(c.descripcion || `Comprá ${c.nombre.toLowerCase()} en Samaco Mendoza. Cuotas sin interés, 15% OFF con transferencia y entrega en obra.`)), imagen: c.imagen };
    }

    case 'marcas': return pagina('Marcas', 'Todas las marcas de pisos, grifería, sanitarios y materiales que encontrás en Samaco Mendoza.');
    case 'marca': {
      const nombre = await marca(ruta.id);
      return nombre ? pagina(`${nombre} en Mendoza`, `Productos ${nombre} en Samaco Mendoza. Cuotas sin interés, 15% OFF con transferencia y envíos en Mendoza.`) : noEncontrada();
    }

    case 'calculadora': return pagina('Calculadora de materiales', 'Calculá cuánto cemento, hierro, ladrillos o pintura necesitás para tu obra con la calculadora de Samaco.');
    case 'sucursales': return pagina('Sucursales en Mendoza', 'Casa Central, Luján de Cuyo y Samaco Instalaciones: direcciones, horarios y cómo llegar.');
    case 'financiacion': return pagina('Financiación y medios de pago', 'Cuotas sin interés, descuentos con transferencia y todas las promociones bancarias vigentes en Samaco.');
    case 'ayuda': return pagina('Cambios, devoluciones y garantía', 'Pedí ayuda con tu compra en Samaco: cambios, devoluciones, productos dañados y garantía.');
    case 'privacidad': return pagina('Política de privacidad', 'Qué datos pide Samaco en su tienda online, para qué los usa, con quién los comparte y cómo ejercer tus derechos.');
    case 'terminos': return pagina('Términos y condiciones', 'Condiciones de compra en la tienda online de Samaco: precios, medios de pago, entrega en Mendoza, facturación y devoluciones.');
    case 'arrepentimiento': return pagina('Botón de arrepentimiento', 'Tenés 10 días corridos para arrepentirte de una compra hecha en la web de Samaco. Sin costo y sin registrarte.');
    case 'profesionales': return pagina('Círculo de Profesionales', 'El club de Samaco para arquitectos, ingenieros, constructores y desarrolladores: precios especiales, eventos y asesoramiento.');
    case 'pro-registro': return pagina('Unite al Círculo de Profesionales', 'Pedí tu alta al Círculo de Profesionales Samaco.');
    case 'evento': {
      const e = EVENTOS.find(x => x.id === ruta.id);
      return e ? { ...pagina(`${e.titulo} — Círculo de Profesionales`, recortar(e.descripcion)), imagen: e.imagen } : noEncontrada();
    }
    // Páginas privadas o de resultados: se sirven, pero no se indexan.
    case 'search': return pagina('Búsqueda', DESCRIPCION_HOME, false);
    case 'favoritos': return pagina('Mis favoritos', DESCRIPCION_HOME, false);
    case 'cuenta': return pagina('Mi cuenta', DESCRIPCION_HOME, false);
    case 'pagar': case 'pagar-resultado': return pagina('Pagar', DESCRIPCION_HOME, false);
    case 'pro-ingresar': return pagina('Ingresar al Círculo de Profesionales', DESCRIPCION_HOME, false);
    case 'panel': return pagina('Mi panel — Círculo de Profesionales', DESCRIPCION_HOME, false);
    default: return noEncontrada();
  }
}

function noEncontrada(): Meta {
  return { status: 404, titulo: `Página no encontrada | ${NOMBRE}`, descripcion: DESCRIPCION_HOME, indexar: false };
}

// ── HTML ────────────────────────────────────────────────────────────────────

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const absoluta = (url: string, origen: string) => (url.startsWith('http') ? url : `${origen}${url}`);

let plantilla: string | null = null;
async function indexHtml(origen: string): Promise<string> {
  if (plantilla) return plantilla;
  // En Vercel el index.html del build viaja con la función (vercel.json → includeFiles). En local, lo sirve Vite.
  try {
    plantilla = await readFile(path.join(process.cwd(), 'dist', 'index.html'), 'utf8');
  } catch {
    plantilla = await (await fetch(`${origen}/index.html`)).text();
  }
  return plantilla;
}

function armar(html: string, m: Meta, origen: string, pathname: string): string {
  const canonical = `${origen}${pathname}`;
  const imagen = absoluta(m.imagen ?? '/logo-samaco.png', origen);
  const etiquetas = [
    `<link rel="canonical" href="${esc(canonical)}" />`,
    m.indexar ? '' : '<meta name="robots" content="noindex, follow" />',
    `<meta property="og:site_name" content="${NOMBRE}" />`,
    `<meta property="og:locale" content="es_AR" />`,
    `<meta property="og:type" content="${m.tipo ?? 'website'}" />`,
    `<meta property="og:title" content="${esc(m.titulo)}" />`,
    `<meta property="og:description" content="${esc(m.descripcion)}" />`,
    `<meta property="og:url" content="${esc(canonical)}" />`,
    `<meta property="og:image" content="${esc(imagen)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    ...(m.jsonLd ?? []).map(j => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`),
  ].filter(Boolean).join('\n    ');

  return html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(m.titulo)}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(m.descripcion)}" />`)
    .replace('</head>', `    ${etiquetas}\n  </head>`);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? url.host;
  const proto = request.headers.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  const origen = `${proto}://${host}`;
  const pathname = (url.searchParams.get('ruta') || '/').replace(/\/+$/, '') || '/';

  // URLs de la web vieja (WooCommerce): 301 a su equivalente (api/_lib/urls-viejas.ts).
  const vieja = await redireccionVieja(pathname);
  if (vieja) {
    return new Response(null, {
      status: 301,
      headers: { Location: `${origen}${vieja}`, 'Cache-Control': 'public, max-age=3600, s-maxage=86400' },
    });
  }

  let m: Meta;
  try {
    m = await metaDe(pathname, origen);
  } catch (e) {
    // Si Shopify no responde, la página se sirve igual con los datos genéricos (el front la completa).
    console.error('[html]', pathname, e);
    m = { status: 200, titulo: TITULO_HOME, descripcion: DESCRIPCION_HOME, indexar: true };
  }

  const html = armar(await indexHtml(origen), m, origen, pathname);
  return new Response(html, {
    status: m.status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': m.status === 200 ? 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400' : 'public, max-age=0, s-maxage=60',
    },
  });
}
