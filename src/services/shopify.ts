import { Category, Product } from '../types';
import { CommerceService, ProductFilter } from './commerce';
import { aplanarCategorias } from '../lib/categorias';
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
 *      caracteristicas (list.single_line_text_field)
 *      especificaciones (json)                   {"Medida": "60x60", "Uso": "Interior", …} → tabla de la ficha
 *  - Tags: `destacado` (home) y `nuevo` (badge).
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

const PRODUCT_FIELDS = /* GraphQL */ `
  fragment ProductFields on Product {
    id handle title description descriptionHtml vendor productType tags availableForSale
    featuredImage { url }
    images(first: 10) { nodes { url } }
    variants(first: 1) {
      nodes { id sku availableForSale price { amount } compareAtPrice { amount } }
    }
    cashPrice:    metafield(namespace: "samaco", key: "precio_contado")  { value }
    boxM2:        metafield(namespace: "samaco", key: "m2_por_caja")     { value }
    installments: metafield(namespace: "samaco", key: "cuotas")          { value }
    features:     metafield(namespace: "samaco", key: "caracteristicas") { value }
    specs:        metafield(namespace: "samaco", key: "especificaciones") { value }
  }
`;

interface ShopifyProduct {
  id: string; handle: string; title: string; description: string; descriptionHtml: string;
  vendor: string; productType: string; tags: string[]; availableForSale: boolean;
  featuredImage: { url: string } | null;
  images: { nodes: { url: string }[] };
  variants: { nodes: {
    id: string; sku: string | null; availableForSale: boolean;
    price: { amount: string }; compareAtPrice: { amount: string } | null;
  }[] };
  cashPrice: { value: string } | null;
  boxM2: { value: string } | null;
  installments: { value: string } | null;
  features: { value: string } | null;
  specs: { value: string } | null;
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
  const images       = p.images.nodes.map(i => i.url);

  return {
    id: p.id,
    handle: p.handle,
    variantId: variant?.id,
    name: m2 ? sinCaja(p.title) : p.title,
    m2PorCaja: m2,
    brand: p.vendor,
    category: p.productType,
    price,
    listPrice,
    cashPrice,
    installments,
    installmentPrice: Math.round(price / installments),
    image: p.featuredImage?.url ?? images[0] ?? '/sin-foto.svg', // Paljet/Shopify pueden traer productos sin foto
    images,
    stock: available,
    stockStatus: available ? 'in_stock' : 'out_of_stock',
    sku: variant?.sku ?? '',
    description: p.description,
    descriptionHtml: p.descriptionHtml || undefined,
    features: parseList(p.features?.value),
    specs: parseSpecs(p.specs?.value),
    discount: compareAt > price ? Math.round((1 - price / compareAt) * 100) : undefined,
    isNew: p.tags.includes('nuevo'),
    isFeatured: p.tags.includes('destacado'),
  };
}

// ── Queries ──────────────────────────────────────────────────────────

const MAX_PAGE = 250;

let categoriesPromise: Promise<Category[]> | null = null;

interface MenuItem {
  title: string;
  resource: {
    __typename: string; handle?: string; description?: string;
    image?: { url: string } | null; icon?: { value: string } | null;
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

/** Solo los elementos del menú que apuntan a una colección se vuelven categorías. */
function toCategory(item: MenuItem, parentId?: string): Category | null {
  const r = item.resource;
  if (r?.__typename !== 'Collection' || !r.handle) return null;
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

async function productsQuery(query: string | null, first: number): Promise<Product[]> {
  const data = await storefront<{ products: { nodes: ShopifyProduct[] } }>(/* GraphQL */ `
    ${PRODUCT_FIELDS}
    query Products($first: Int!, $query: String) {
      products(first: $first, query: $query) { nodes { ...ProductFields } }
    }
  `, { first, query });
  return data.products.nodes.map(toProduct);
}

const escapeQuery = (s: string) => s.replace(/["\\]/g, '\\$&');

export const shopifyCommerce: CommerceService = {
  name: 'shopify',

  getCategories,

  async getProducts(filter: ProductFilter = {}) {
    const first = Math.min(filter.limit ?? MAX_PAGE, MAX_PAGE);
    const tagQuery = filter.featured ? 'tag:destacado' : null;

    if (filter.category) {
      const cat = aplanarCategorias(await getCategories()).find(c => c.name === filter.category);
      if (!cat) return [];
      const data = await storefront<{ collection: { products: { nodes: ShopifyProduct[] } } | null }>(/* GraphQL */ `
        ${PRODUCT_FIELDS}
        query CollectionProducts($handle: String!, $first: Int!) {
          collection(handle: $handle) { products(first: $first) { nodes { ...ProductFields } } }
        }
      `, { handle: cat.id, first });
      const list = (data.collection?.products.nodes ?? []).map(toProduct);
      return filter.featured ? list.filter(p => p.isFeatured) : list;
    }

    return productsQuery(tagQuery, first);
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

  async searchProducts(query, limit = 10) {
    const q = query.trim();
    if (!q) return [];
    return productsQuery(q, limit);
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
