import { Category, Product } from '../types';
import { AvisoParcial, CommerceService, ProductFilter } from './commerce';
import { aplanarCategorias } from '../lib/categorias';
import { agruparMarcas } from '../lib/marcas';
import { agruparFamilias, mismaFamilia, palabrasFamilia } from '../lib/familia';
import { relacionadosDe, subcategoriasQueCompletan } from '../lib/relacionados';
import { m2PorCaja, precioCaja, sinCaja } from '../lib/caja';

/**
 * Provider Shopify (Storefront API, headless).
 * Shopify recibe catálogo/precios/stock desde Paljet; acá solo leemos y creamos el carrito.
 *
 * Convenciones de datos en Shopify (acordar con quien arme la sync Paljet → Shopify):
 *  - Categorías  = colecciones enlazadas en el menú "Categorías sitio" (handle `categorias-sitio`, configurable con
 *                  VITE_SHOPIFY_MENU_HANDLE; si no existe se usa "main-menu"). Elementos anidados = subcategorías.
 *                  Ícono opcional en el metafield de colección `samaco.icono`.
 *  - Marca       = vendor.  Categoría = productType.
 *  - Precio      = precio de la 1ª variante; precio de lista = compareAtPrice (si no hay, = precio).
 *  - Metafields de producto (namespace `samaco`):
 *      precio_contado  (number_decimal)          precio débito/transferencia; si falta, precio −15 %.
 *      cuotas          (number_integer)          cuotas sin interés; si falta, 9.
 *      m2_por_caja     (number_decimal)          cerámicos: m² de cada caja; si falta, sale del nombre "(CJ2.16)" (lib/caja.ts).
 *      familia, color, medida (single_line_text_field)  productos que se muestran juntos (lib/familia.ts).
 *      caracteristicas (list.single_line_text_field)
 *      especificaciones (json)                   {"Medida": "60x60", "Uso": "Interior", …} → tabla de la ficha
 *  - Tags: `destacado` (home), `nuevo` (badge) y `sub:<slug>` (subcategoría).
 *  - Complementarios elegidos a mano: app Search & Discovery de Shopify (van primero en "Completá tu compra").
 */

const DOMAIN      = import.meta.env.VITE_SHOPIFY_STORE_DOMAIN as string | undefined;
const TOKEN       = import.meta.env.VITE_SHOPIFY_STOREFRONT_TOKEN as string | undefined;
const API_VERSION = (import.meta.env.VITE_SHOPIFY_API_VERSION as string | undefined) ?? '2025-07';
const MENU_HANDLE = (import.meta.env.VITE_SHOPIFY_MENU_HANDLE as string | undefined) ?? 'categorias-sitio';

const CASH_DISCOUNT        = 0.15;
const DEFAULT_INSTALLMENTS = 9;

export const isShopifyConfigured = Boolean(DOMAIN && TOKEN);

async function storefront<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`https://${DOMAIN}/api/${API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Storefront-Access-Token': TOKEN!,
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`Shopify Storefront API ${res.status}`);
  const json = await res.json();
  if (json.errors?.length) throw new Error(json.errors.map((e: { message: string }) => e.message).join('; '));
  return json.data as T;
}

// ── Mapeo ────────────────────────────────────────────────────────────

/** Lo que necesitan las tarjetas de un listado: sin descripción ni galería pesa menos de la mitad. */
const LIST_FIELDS = /* GraphQL */ `
  fragment ListFields on Product {
    id handle title vendor productType tags availableForSale
    featuredImage { url }
    variants(first: 1) {
      nodes { id sku availableForSale price { amount } compareAtPrice { amount } }
    }
    cashPrice:    metafield(namespace: "samaco", key: "precio_contado")  { value }
    boxM2:        metafield(namespace: "samaco", key: "m2_por_caja")     { value }
    familia:      metafield(namespace: "samaco", key: "familia")         { value }
    color:        metafield(namespace: "samaco", key: "color")           { value }
    medida:       metafield(namespace: "samaco", key: "medida")          { value }
    orden:        metafield(namespace: "samaco", key: "orden")           { value }
    installments: metafield(namespace: "samaco", key: "cuotas")          { value }
  }
`;

/** Todo, para la ficha. */
const PRODUCT_FIELDS = /* GraphQL */ `
  ${LIST_FIELDS}
  fragment ProductFields on Product {
    ...ListFields
    description descriptionHtml
    images(first: 10) { nodes { url } }
    features:     metafield(namespace: "samaco", key: "caracteristicas") { value }
    specs:        metafield(namespace: "samaco", key: "especificaciones") { value }
  }
`;

interface ShopifyProduct {
  id: string; handle: string; title: string;
  vendor: string; productType: string; tags: string[]; availableForSale: boolean;
  featuredImage: { url: string } | null;
  variants: { nodes: {
    id: string; sku: string | null; availableForSale: boolean;
    price: { amount: string }; compareAtPrice: { amount: string } | null;
  }[] };
  cashPrice: { value: string } | null;
  boxM2: { value: string } | null;
  familia: { value: string } | null;
  color: { value: string } | null;
  medida: { value: string } | null;
  orden: { value: string } | null;
  installments: { value: string } | null;
  // Solo con PRODUCT_FIELDS:
  description?: string;
  descriptionHtml?: string;
  images?: { nodes: { url: string }[] };
  features?: { value: string } | null;
  specs?: { value: string } | null;
}

function parseList(value: string | undefined): string[] {
  if (!value) return [];
  try { const v = JSON.parse(value); return Array.isArray(v) ? v.map(String) : []; } catch { return []; }
}

/** Metafield JSON {"Medida": "60x60", "Uso": "Interior"} → filas de la tabla de especificaciones. */
function parseSpecs(value: string | undefined): Product['specs'] {
  if (!value) return undefined;
  try {
    const v = JSON.parse(value);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
    const rows = Object.entries(v).filter(([, val]) => val !== null && val !== '').map(([label, val]) => ({ label, value: String(val) }));
    return rows.length ? rows : undefined;
  } catch { return undefined; }
}

function toProduct(p: ShopifyProduct): Product {
  const variant      = p.variants.nodes[0];
  // Cerámicos: Shopify trae el precio por m²; acá todos los precios pasan a ser los de la caja.
  const m2           = m2PorCaja(p.title, p.boxM2?.value);
  const pesos        = (v: string) => precioCaja(Number(v), m2 ?? 1);
  const price        = pesos(variant?.price.amount ?? '0');
  const compareAt    = variant?.compareAtPrice ? pesos(variant.compareAtPrice.amount) : 0;
  const listPrice    = compareAt > price ? compareAt : price;
  const installments = Number(p.installments?.value) || DEFAULT_INSTALLMENTS;
  const cashPrice    = p.cashPrice ? pesos(p.cashPrice.value) : Math.round(price * (1 - CASH_DISCOUNT));
  const available    = variant?.availableForSale ?? p.availableForSale;
  const images       = p.images?.nodes.map(i => i.url);

  return {
    id: p.id,
    handle: p.handle,
    variantId: variant?.id,
    name: m2 ? sinCaja(p.title) : p.title,
    m2PorCaja: m2,
    familia: p.familia?.value || undefined,
    color: p.color?.value || undefined,
    medida: p.medida?.value || undefined,
    orden: p.orden?.value ? Number(p.orden.value) : undefined,
    brand: p.vendor,
    category: p.productType,
    sub: p.tags.find(t => t.startsWith('sub:'))?.slice(4),
    price,
    listPrice,
    cashPrice,
    installments,
    installmentPrice: Math.round(price / installments),
    image: p.featuredImage?.url ?? images?.[0] ?? '/sin-foto.svg', // Paljet/Shopify pueden traer productos sin foto
    images,
    stock: available,
    stockStatus: available ? 'in_stock' : 'out_of_stock',
    sku: variant?.sku ?? '',
    description: p.description ?? '',
    descriptionHtml: p.descriptionHtml || undefined,
    features: parseList(p.features?.value),
    specs: parseSpecs(p.specs?.value),
    discount: compareAt > price ? Math.round((1 - price / compareAt) * 100) : undefined,
    isNew: p.tags.includes('nuevo'),
    isFeatured: p.tags.includes('destacado'),
  };
}

// ── Queries ──────────────────────────────────────────────────────────

/** Máximo de productos por pedido de la Storefront API. */
const MAX_PAGE = 250;
/** Tope de seguridad de un listado completo: 40 tandas = 10.000 productos. */
const MAX_TANDAS = 40;

interface Tanda { nodes: ShopifyProduct[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } }
/** Pide una tanda de productos a partir del cursor. */
type PedirTanda = (first: number, after: string | null) => Promise<Tanda | undefined>;

let categoriesPromise: Promise<Category[]> | null = null;

interface MenuItem {
  title: string;
  resource: {
    __typename: string; handle?: string; description?: string;
    image?: { url: string } | null; icon?: { value: string } | null;
    products?: { nodes: { id: string }[] };
  } | null;
  items?: MenuItem[];
}

const COLLECTION_FIELDS = /* GraphQL */ `
  title
  resource {
    __typename
    ... on Collection {
      handle description
      image { url }
      icon: metafield(namespace: "samaco", key: "icono") { value }
      products(first: 1) { nodes { id } }
    }
  }
`;

const CATEGORIES_QUERY = /* GraphQL */ `
  query Categories($menu: String!) {
    menu(handle: $menu) {
      items {
        ${COLLECTION_FIELDS}
        items { ${COLLECTION_FIELDS} }
      }
    }
  }
`;

/**
 * Solo los elementos del menú que apuntan a una colección se vuelven categorías. Las que no tienen productos activos no
 * se muestran (aparecen solas cuando se activan), salvo Ofertas, que se llena y se vacía con cada promo.
 */
function toCategory(item: MenuItem, parentId?: string): Category | null {
  const r = item.resource;
  if (r?.__typename !== 'Collection' || !r.handle) return null;
  if (!r.products?.nodes.length && r.handle !== 'ofertas') return null;
  const cat: Category = {
    id: r.handle,
    name: item.title,
    icon: r.icon?.value ?? '',
    image: r.image?.url ?? '',
    description: r.description ?? '',
    parentId,
  };
  const children = (item.items ?? []).map(i => toCategory(i, cat.id)).filter((c): c is Category => c !== null);
  if (children.length) cat.children = children;
  return cat;
}

async function fetchMenu(handle: string) {
  const data = await storefront<{ menu: { items: MenuItem[] } | null }>(CATEGORIES_QUERY, { menu: handle });
  return data.menu;
}

function getCategories(): Promise<Category[]> {
  categoriesPromise ??= (async () => {
    // Menú propio del sitio; si todavía no existe, el "Menú principal" del tema.
    const menu = (await fetchMenu(MENU_HANDLE)) ?? (MENU_HANDLE !== 'main-menu' ? await fetchMenu('main-menu') : null);
    return (menu?.items ?? []).map(i => toCategory(i)).filter((c): c is Category => c !== null);
  })().catch(err => { categoriesPromise = null; throw err; });
  return categoriesPromise;
}

/** Tandas de una búsqueda de productos con los campos de listado. */
const buscarTanda = (query: string | null): PedirTanda => async (first, after) =>
  (await storefront<{ products: Tanda }>(/* GraphQL */ `
    ${LIST_FIELDS}
    query Listado($first: Int!, $after: String, $query: String) {
      products(first: $first, after: $after, query: $query) { nodes { ...ListFields } pageInfo { hasNextPage endCursor } }
    }
  `, { first, after, query })).products;

/** Listado completo: una tanda atrás de otra, avisando lo que va llegando. */
async function traerTodo(pedir: PedirTanda, armar: (lista: Product[]) => Product[], onParcial?: AvisoParcial) {
  const lista: Product[] = [];
  let after: string | null = null;
  for (let i = 0; i < MAX_TANDAS; i++) {
    const tanda = await pedir(MAX_PAGE, after);
    if (!tanda) break;
    lista.push(...tanda.nodes.map(toProduct));
    if (!tanda.pageInfo.hasNextPage) break;
    after = tanda.pageInfo.endCursor;
    onParcial?.(armar(lista));
  }
  return armar(lista);
}

const primeros = (pedir: PedirTanda) => async (n: number) => ((await pedir(n, null))?.nodes ?? []).map(toProduct);

async function productsQuery(query: string | null, first: number): Promise<Product[]> {
  const data = await storefront<{ products: { nodes: ShopifyProduct[] } }>(/* GraphQL */ `
    ${PRODUCT_FIELDS}
    query Products($first: Int!, $query: String) {
      products(first: $first, query: $query) { nodes { ...ProductFields } }
    }
  `, { first, query });
  return data.products.nodes.map(toProduct);
}

const familias = new Map<string, Promise<Product[]>>();

function getFamilia(familia: string): Promise<Product[]> {
  const palabras = palabrasFamilia(familia);
  if (!palabras.length) return Promise.resolve([]);
  let pedido = familias.get(familia);
  if (!pedido) {
    pedido = productsQuery(palabras.map(p => `title:${p}`).join(' AND '), MAX_PAGE)
      .then(lista => lista.filter(p => mismaFamilia(p.familia, familia)));
    pedido.catch(() => familias.delete(familia));
    familias.set(familia, pedido);
  }
  return pedido;
}

/**
 * Pide productos y los junta por familia hasta llegar a `limit` tarjetas. Al agrupar quedan menos, así que si no
 * alcanzan se pide una tanda más grande. `completar`: qué tarjetas traen el resto de su familia cuando la lista vino
 * cortada, para que el "desde" y los colores sean los reales.
 */
async function enTarjetas(pedir: (n: number) => Promise<Product[]>, limit: number, completar: (p: Product) => boolean, siempre = false) {
  let pedidos = limit;
  let lista = await pedir(pedidos);
  let tarjetas = agruparFamilias(lista);
  if (tarjetas.length < limit && lista.length === pedidos && pedidos < MAX_PAGE) {
    pedidos = Math.min(limit * 10, MAX_PAGE);
    lista = await pedir(pedidos);
    tarjetas = agruparFamilias(lista);
  }
  tarjetas = tarjetas.slice(0, limit);
  if (lista.length < pedidos && !siempre) return tarjetas;
  return Promise.all(tarjetas.map(async p => {
    if (!p.familia || !completar(p)) return p;
    const familia = await getFamilia(p.familia).catch(() => []);
    return familia.length > 1 ? agruparFamilias(familia)[0] : p;
  }));
}

const escapeQuery = (s: string) => s.replace(/["\\]/g, '\\$&');

export const shopifyCommerce: CommerceService = {
  name: 'shopify',

  getCategories,

  async getMarcas() {
    // Storefront no lista proveedores: se leen los de todos los productos activos (tope: 40 páginas de 250).
    const vendors: string[] = [];
    let after: string | null = null;
    for (let pagina = 0; pagina < 40; pagina++) {
      const { products }: { products: { nodes: { vendor: string }[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } =
        await storefront(/* GraphQL */ `
          query Vendors($after: String) {
            products(first: 250, after: $after) { nodes { vendor } pageInfo { hasNextPage endCursor } }
          }
        `, { after });
      vendors.push(...products.nodes.map(p => p.vendor));
      if (!products.pageInfo.hasNextPage) break;
      after = products.pageInfo.endCursor;
    }
    return agruparMarcas(vendors);
  },

  async getProducts(filter: ProductFilter = {}, onParcial) {
    const { limit } = filter;
    // Las búsquedas de Shopify son aproximadas: se vuelve a controlar acá.
    const sirve = (p: Product) => (!filter.vendors || filter.vendors.includes(p.brand)) && (!filter.featured || p.isFeatured === true);
    // Fuera de una categoría, el orden comercial lo da samaco.orden (scripts/orden-productos.mjs); sin número, al final.
    // Las categorías no lo necesitan: Shopify ya las devuelve en el orden manual de cada colección.
    const ordenar = (lista: Product[]) => filter.category ? lista : [...lista].sort((x, y) => (x.orden ?? Infinity) - (y.orden ?? Infinity));
    const traer = (tanda: PedirTanda) => {
      if (!limit) {
        return traerTodo(tanda, lista => {
          const ok = ordenar(lista.filter(sirve));
          return filter.agrupar === false ? ok : agruparFamilias(ok);
        }, onParcial);
      }
      const n = Math.min(limit, MAX_PAGE);
      const pedir = async (cuantos: number) => ordenar((await primeros(tanda)(cuantos)).filter(sirve));
      return filter.agrupar === false ? pedir(n) : enTarjetas(pedir, n, () => true, filter.featured);
    };

    if (filter.category) {
      const cat = aplanarCategorias(await getCategories()).find(c => c.name === filter.category);
      if (!cat) return [];
      return traer(async (first, after) => (await storefront<{ collection: { products: Tanda } | null }>(/* GraphQL */ `
        ${LIST_FIELDS}
        query CollectionProducts($handle: String!, $first: Int!, $after: String) {
          collection(handle: $handle) {
            products(first: $first, after: $after) { nodes { ...ListFields } pageInfo { hasNextPage endCursor } }
          }
        }
      `, { handle: cat.id, first, after })).collection?.products);
    }

    if (filter.vendors) {
      const q = filter.vendors.map(v => `vendor:"${v.replace(/["\\]/g, '')}"`).join(' OR ');
      return traer(buscarTanda(q));
    }

    return traer(buscarTanda(filter.featured ? 'tag:destacado' : null));
  },

  getFamilia,

  async getRelacionados(product) {
    // Todo en un pedido: de cada subcategoría que completa, los de la misma marca y algunos más; y los del mismo tipo
    // con precio parecido (en Shopify el precio de los pisos es por m²).
    const precio = product.price / (product.m2PorCaja ?? 1);
    const marca = `vendor:"${escapeQuery(product.brand)}"`;
    const busquedas = subcategoriasQueCompletan(product).flatMap(s => [`tag:"sub:${s}" AND ${marca}`, `tag:"sub:${s}"`]);
    if (product.sub) {
      const tipo = `tag:"sub:${product.sub}"`;
      busquedas.push(`${tipo} AND ${marca}`, `${tipo} AND variants.price:>=${Math.floor(precio * 0.6)} AND variants.price:<=${Math.ceil(precio * 1.7)}`, tipo);
    }
    const data = await storefront<Record<string, { nodes: ShopifyProduct[] } | ShopifyProduct[] | null>>(/* GraphQL */ `
      ${LIST_FIELDS}
      query Relacionados($id: ID!) {
        elegidos: productRecommendations(productId: $id, intent: COMPLEMENTARY) { ...ListFields }
        ${busquedas.map((q, i) => `b${i}: products(first: 40, query: ${JSON.stringify(q)}) { nodes { ...ListFields } }`).join('\n        ')}
      }
    `, { id: product.id });
    const { elegidos, ...resto } = data;
    const candidatos = Object.values(resto).flatMap(r => (r as { nodes: ShopifyProduct[] }).nodes).map(toProduct);
    return relacionadosDe(product, candidatos, ((elegidos as ShopifyProduct[] | null) ?? []).map(toProduct));
  },

  async getProductByHandle(handle) {
    const data = await storefront<{ product: ShopifyProduct | null }>(/* GraphQL */ `
      ${PRODUCT_FIELDS}
      query ProductByHandle($handle: String!) { product(handle: $handle) { ...ProductFields } }
    `, { handle });
    return data.product ? toProduct(data.product) : null;
  },

  async getProductsByIds(ids) {
    if (!ids.length) return [];
    const data = await storefront<{ nodes: (ShopifyProduct | null)[] }>(/* GraphQL */ `
      ${PRODUCT_FIELDS}
      query ProductsByIds($ids: [ID!]!) { nodes(ids: $ids) { ... on Product { ...ProductFields } } }
    `, { ids });
    return data.nodes.filter((n): n is ShopifyProduct => Boolean(n?.id)).map(toProduct);
  },

  async getProductsBySkus(skus) {
    if (!skus.length) return [];
    const list = await productsQuery(skus.map(s => `sku:"${escapeQuery(s)}"`).join(' OR '), skus.length);
    // Respetar el orden pedido (los kits listan sus productos en orden).
    return skus.map(sku => list.find(p => p.sku === sku)).filter(p => p !== undefined);
  },

  async searchProducts(query, limit = 10, onParcial) {
    const q = query.trim();
    if (!q) return [];
    if (limit > MAX_PAGE) return traerTodo(buscarTanda(q), agruparFamilias, onParcial);
    // Buscando un color puntual ("blenda") la tarjeta muestra solo ese color: no se completa la familia.
    return enTarjetas(primeros(buscarTanda(q)), limit, p => (p.grupo?.colores.length ?? 0) > 1);
  },

  async createCheckout(lines, { atributos = [] } = {}) {
    const missing = lines.filter(l => !l.product.variantId);
    if (missing.length) {
      return {
        ok: false,
        reason: 'missing_variant',
        message: `Estos productos no están disponibles para comprar online: ${missing.map(l => l.product.name).join(', ')}.`,
      };
    }
    const crear = () => storefront<{ cartCreate: {
      cart: { checkoutUrl: string } | null;
      userErrors: { message: string }[];
    } }>(/* GraphQL */ `
      mutation CartCreate($lines: [CartLineInput!]!, $attributes: [AttributeInput!]) {
        cartCreate(input: { lines: $lines, attributes: $attributes }) {
          cart { checkoutUrl }
          userErrors { message }
        }
      }
    `, {
      lines: lines.map(l => ({ merchandiseId: l.product.variantId, quantity: l.quantity })),
      attributes: atributos,
    });
    try {
      const data = await crear();
      const { cart, userErrors } = data.cartCreate;
      if (!cart || userErrors.length) {
        return { ok: false, reason: 'error', message: userErrors.map(e => e.message).join('; ') || 'No se pudo crear el carrito.' };
      }
      return { ok: true, url: cart.checkoutUrl };
    } catch (err) {
      return { ok: false, reason: 'error', message: (err as Error).message };
    }
  },
};
