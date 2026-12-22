export interface Product {
  id: string;
  /** Slug para URLs (handle de Shopify). */
  handle?: string;
  /** ID de la variante en Shopify (gid://shopify/ProductVariant/…). Lo necesita el checkout. */
  variantId?: string;
  name: string;
  brand: string;
  category: string;
  subcategory?: string;
  /** Subcategoría como slug (tag `sub:…` de Shopify): acabados (lib/acabado.ts) y relacionados (lib/relacionados.ts). */
  sub?: string;
  /** Precio de la unidad que se agrega al carrito (en cerámicos, la caja entera). */
  price: number;
  /** Cerámicos y porcelanatos: se muestran por m² y se venden por caja de estos m². */
  m2PorCaja?: number;
  /** Familia (metafield samaco.familia): productos iguales que solo cambian de color o medida (lib/familia.ts). */
  familia?: string;
  color?: string;
  medida?: string;
  /** Posición en el catálogo completo (metafield samaco.orden, lo carga scripts/orden-productos.mjs). */
  orden?: number;
  /** Solo en la tarjeta que representa a varios productos de una familia. */
  grupo?: { colores: string[]; medidas: string[]; desde: boolean };
  listPrice: number;
  cashPrice: number;
  installments?: number;
  installmentPrice?: number;
  image: string;
  images?: string[];
  stock: boolean;
  stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock';
  sku: string;
  description: string;
  /** Descripción con formato (Shopify: descriptionHtml, la cargan desde el admin). */
  descriptionHtml?: string;
  features: string[];
  /** Especificaciones técnicas (Shopify: metafield samaco.especificaciones, JSON {"Medida": "60x60", …}). */
  specs?: { label: string; value: string }[];
  discount?: number;
  isNew?: boolean;
  isFeatured?: boolean;
}

export type View =
  | 'home' | 'category' | 'marcas' | 'product' | 'calculadora' | 'sucursales' | 'financiacion' | 'favoritos'
  // Círculo de Profesionales
  | 'pagar' | 'pagar-resultado' | 'cuenta' | 'ayuda' | 'arrepentimiento' | 'privacidad' | 'terminos'
  | 'profesionales' | 'pro-ingresar' | 'pro-registro' | 'panel';

export interface Category {
  /** En Shopify es el handle de la colección. */
  id: string;
  name: string;
  icon: string;
  image: string;
  description: string;
  /** Subcategorías (en Shopify: elementos anidados del menú del sitio). */
  children?: Category[];
  /** id de la categoría padre, solo en subcategorías. */
  parentId?: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface Review {
  id: number;
  rating: number;
  userName: string;
  date: string;
  title: string;
  comment: string;
}
