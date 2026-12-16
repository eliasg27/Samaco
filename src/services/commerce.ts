import type { Marca } from '../lib/marcas';
import type { Relacionados } from '../lib/relacionados';
import { Category, Product } from '../types';

/**
 * Contrato entre el front y la fuente de datos.
 * Hoy lo implementa el mock (mock.ts); en producción, Shopify Storefront API (shopify.ts),
 * que a su vez recibe catálogo, precios y stock sincronizados desde Paljet.
 * Los componentes nunca importan un provider directo: usan `commerce` (index.ts) o los hooks.
 */

export interface ProductFilter {
  /** Nombre de la categoría (como se muestra en el menú). */
  category?: string;
  /** Nombres de proveedor de una marca (Marca.vendors). */
  vendors?: string[];
  featured?: boolean;
  /** Sin límite = el listado completo. */
  limit?: number;
  /** false = cada color y medida por separado (por defecto se juntan en una tarjeta por familia). */
  agrupar?: boolean;
}

/** Recibe lo que ya llegó de un listado largo mientras se trae el resto. */
export type AvisoParcial = (productos: Product[]) => void;

export interface CheckoutLine {
  product: Product;
  quantity: number;
}

export type CheckoutResult =
  | { ok: true; url: string }
  | { ok: false; reason: 'not_configured' | 'missing_variant' | 'error'; message: string };

export interface CommerceService {
  readonly name: 'mock' | 'shopify';
  getCategories(): Promise<Category[]>;
  /** Marcas con productos activos, por orden alfabético. */
  getMarcas(): Promise<Marca[]>;
  /**
   * Los productos de un listado vienen sin descripción, características ni galería (pesan mucho y solo los usa la ficha).
   * Sin `limit` se traen todos, de a tandas: `onParcial` recibe lo que va llegando.
   */
  getProducts(filter?: ProductFilter, onParcial?: AvisoParcial): Promise<Product[]>;
  /** Producto por handle (el slug de la URL /productos/:handle). null si no existe. */
  getProductByHandle(handle: string): Promise<Product | null>;
  getProductsByIds(ids: string[]): Promise<Product[]>;
  getProductsBySkus(skus: string[]): Promise<Product[]>;
  /** Todos los colores y medidas de una familia (Product.familia). */
  getFamilia(familia: string): Promise<Product[]>;
  /** Complementos y alternativas para la ficha (lib/relacionados.ts). */
  getRelacionados(product: Product): Promise<Relacionados>;
  /** `limit: Infinity` = todos los resultados, de a tandas como en getProducts. */
  searchProducts(query: string, limit?: number, onParcial?: AvisoParcial): Promise<Product[]>;
  /**
   * Crea el carrito en la plataforma y devuelve la URL del checkout (Shopify).
   * `atributos`: datos que viajan al pedido (facturación: DNI/CUIT, razón social, domicilio fiscal).
   */
  createCheckout(lines: CheckoutLine[], opciones?: OpcionesCheckout): Promise<CheckoutResult>;
}

export interface OpcionesCheckout {
  atributos?: { key: string; value: string }[];
}
