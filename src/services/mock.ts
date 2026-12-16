import { agruparFamilias, mismaFamilia } from '../lib/familia';
import { agruparMarcas } from '../lib/marcas';
import { relacionadosDe } from '../lib/relacionados';
import { slugify } from '../lib/slug';
import { Category, Product } from '../types';
import { CommerceService, ProductFilter } from './commerce';
import { CATEGORIES, PRODUCTS as RAW_PRODUCTS } from './mock-data';

// En Shopify cada producto trae su handle; en el mock lo derivamos del nombre.
const PRODUCTS = RAW_PRODUCTS.map(p => ({ ...p, handle: p.handle ?? slugify(p.name), sub: p.subcategory && slugify(p.subcategory) }));

// Subcategorías del mock: las que tienen los productos de cada categoría (en Shopify salen del menú anidado).
const CATEGORIES_WITH_CHILDREN: Category[] = CATEGORIES.map(cat => {
  const subs = [...new Set(PRODUCTS.filter(p => p.category === cat.name && p.subcategory).map(p => p.subcategory!))];
  return subs.length === 0 ? cat : {
    ...cat,
    children: subs.map(name => ({ id: slugify(name), name, icon: cat.icon, image: cat.image, description: `${name} — ${cat.name}`, parentId: cat.id })),
  };
});

/** Provider de desarrollo: datos locales de mock-data.ts. Se usa mientras no haya credenciales de Shopify. */
export const mockCommerce: CommerceService = {
  name: 'mock',

  async getCategories() {
    return CATEGORIES_WITH_CHILDREN;
  },

  async getMarcas() {
    return agruparMarcas(PRODUCTS.map(p => p.brand));
  },

  async getProducts(filter: ProductFilter = {}) {
    let list: Product[] = PRODUCTS;
    // En Shopify "Ofertas" es una colección más; en el mock la armamos con los productos con descuento.
    if (filter.category === 'Ofertas') list = list.filter(p => p.discount);
    else if (filter.category)          list = list.filter(p => p.category === filter.category || p.subcategory === filter.category);
    if (filter.vendors) list = list.filter(p => filter.vendors!.includes(p.brand));
    if (filter.featured) list = list.filter(p => p.isFeatured);
    if (filter.agrupar !== false) list = agruparFamilias(list);
    return filter.limit ? list.slice(0, filter.limit) : list;
  },

  async getFamilia(familia) {
    return PRODUCTS.filter(p => mismaFamilia(p.familia, familia));
  },

  async getRelacionados(product) {
    return relacionadosDe(product, PRODUCTS);
  },

  async getProductByHandle(handle) {
    return PRODUCTS.find(p => p.handle === handle) ?? null;
  },

  async getProductsByIds(ids) {
    return ids.map(id => PRODUCTS.find(p => p.id === id)).filter(p => p !== undefined);
  },

  async getProductsBySkus(skus) {
    return skus.map(sku => PRODUCTS.find(p => p.sku === sku)).filter(p => p !== undefined);
  },

  async searchProducts(query, limit = 10) {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return agruparFamilias(PRODUCTS
      .filter(p => p.name.toLowerCase().includes(q) || p.brand.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)))
      .slice(0, limit);
  },

  async createCheckout() {
    return {
      ok: false,
      reason: 'not_configured',
      message: 'El checkout de Shopify todavía no está conectado. Mientras tanto podés pedir presupuesto por WhatsApp.',
    };
  },
};
