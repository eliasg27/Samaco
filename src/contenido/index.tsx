import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { View } from '../types';
import {
  CINTA, LEGAL, MEDIOS_PAGO, MedioPago, PROMO_DESTACADA, PromoDestacada, Vigencia, estaVigente,
} from '../financiacion/data';
import { type DisenoBanner, PRODUCTOS_BANNER, claveMarca } from './opciones';
import { LOGOS_MARCAS } from './marcas';
export { imagenBannerPorDefecto } from './opciones';

/**
 * Contenido editable del sitio (promos, banners de la home, cinta superior, leyenda legal).
 * Se edita en Shopify → Contenido → Metaobjetos y llega por /api/contenido. Mientras carga, o si
 * Shopify no responde o no tiene nada cargado, se usan los datos del código (financiacion/data.ts y BANNERS).
 */

export interface Banner {
  id: string;
  etiqueta: string;
  /** Admite saltos de línea. */
  titulo: string;
  /** Admite {vigencia}. */
  bajada: string;
  boton: string;
  destino: View;
  /** Nombre de la categoría tal como está en el menú del sitio. Si está, el botón lleva ahí y no a `destino`. */
  categoria?: string;
  imagen: string;
  colorEtiqueta: string;
  /** Sin diseño = foto de fondo con el texto encima. Con diseño no se usan etiqueta, imagen ni colorEtiqueta. */
  diseno?: DisenoBanner;
  /** El número o descuento grande. Ej: "9", "15% OFF". */
  promoNumero?: string;
  /** Lo que acompaña a promoNumero. Ej: "con transferencia". */
  promoTexto?: string;
  /** Tarjetas o marcas (hasta 3). */
  logos?: string[];
  /** Productos recortados (PNG/WebP sin fondo) o, en el diseño de pisos, las piezas. */
  productos?: { imagen: string; nombre?: string }[];
  vigencia: Vigencia;
  /** Fecha desde la que se muestra (YYYY-MM-DD). */
  desde?: string;
}

/** Vidriera de la home: banner vertical con la promo + carrusel con los productos de una categoría. */
export interface Vidriera {
  id: string;
  /** Título de la sección. */
  titulo: string;
  /** Lo grande del banner. Ej: "Hasta 12 cuotas sin interés". */
  promo: string;
  /** Texto chico del banner. Admite {vigencia}. */
  bajada: string;
  /** Nombre de la categoría tal como está en el menú del sitio. */
  categoria: string;
  /** Vacía = la imagen de la categoría. */
  imagen: string;
  /** Logos de tarjetas / bancos (mismos nombres que en las promos). */
  tarjetas: string[];
  vigencia: Vigencia;
  desde?: string;
}

/** Baldosa del mosaico de categorías de la home: foto, nombre y las promos ("hasta 15% OFF", "hasta 9 cuotas"). */
export interface BaldosaMosaico {
  id: string;
  /** Lo que dice el cartel. Por defecto, el nombre de la categoría. */
  titulo: string;
  /** Nombre de la categoría tal como está en el menú del sitio. */
  categoria: string;
  /** Vacía = la imagen de la categoría. */
  imagen: string;
  /** "hasta X% OFF" (opcional). */
  descuento?: number;
  /** "hasta X cuotas sin interés" (opcional). */
  cuotas?: number;
  /** completo = todo el ancho (en compu, media fila); mitad = una columna. */
  ancho: 'completo' | 'mitad';
  vigencia: Vigencia;
  desde?: string;
}

export interface Contenido {
  medios: MedioPago[];
  destacada: PromoDestacada | null;
  banners: Banner[];
  vidrieras: Vidriera[];
  /** Vacío = se arma solo con las categorías del menú. */
  mosaico: BaldosaMosaico[];
  cinta: string[];
  legal: string;
  /** Logo de cada marca (Shopify → metaobjeto "Marca"), por nombre normalizado con claveMarca(). */
  marcas: Record<string, string>;
}

export const BANNERS: Banner[] = [
  {
    id: 'financiacion', diseno: 'numero', promoNumero: '9', titulo: 'Cuotas\nsin interés', bajada: 'En todos los productos, todos los días',
    logos: ['BNA+', 'Visa', 'Mastercard'], productos: PRODUCTOS_BANNER.numero, boton: 'Ver financiación', destino: 'financiacion',
    etiqueta: '', imagen: '', colorEtiqueta: '', vigencia: 'mensual',
  },
  {
    id: 'pisos', diseno: 'piezas', titulo: 'Piso nuevo\ncasa nueva', promoNumero: '9', promoTexto: 'cuotas\nsin interés', bajada: '',
    productos: PRODUCTOS_BANNER.piezas, boton: 'Ver pisos y revestimientos', destino: 'category',
    categoria: 'Pisos y revestimientos', etiqueta: '', imagen: '', colorEtiqueta: '', vigencia: 'mensual',
  },
  {
    id: 'griferia', diseno: 'palabra', titulo: 'Grifería', promoNumero: '15% OFF', promoTexto: 'con transferencia', bajada: '',
    productos: PRODUCTOS_BANNER.palabra, boton: 'Ver grifería', destino: 'category',
    categoria: 'Grifería', etiqueta: '', imagen: '', colorEtiqueta: '', vigencia: 'mensual',
  },
  {
    id: 'sanitarios', diseno: 'nichos', titulo: 'Estrená\nbaño', promoNumero: '15% OFF', promoTexto: 'con transferencia', bajada: '',
    productos: PRODUCTOS_BANNER.nichos, boton: 'Ver sanitarios', destino: 'category',
    categoria: 'Sanitarios', etiqueta: '', imagen: '', colorEtiqueta: '', vigencia: 'mensual',
  },
];

/** Respaldo: si no hay vidrieras cargadas en Shopify. Una categoría que no existe o no tiene productos no se muestra. */
export const VIDRIERAS: Vidriera[] = [
  {
    id: 'obra-gruesa', titulo: 'Todo para tu obra gruesa', promo: '9 cuotas sin interés',
    bajada: 'Cemento, hierro, ladrillos y más. Vigente hasta el {vigencia}.', categoria: 'Obra Gruesa', imagen: '',
    tarjetas: ['BNA+', 'Visa', 'Mastercard'], vigencia: 'mensual',
  },
  {
    id: 'pisos', titulo: 'Renová tus pisos y revestimientos', promo: '15% OFF con transferencia',
    bajada: 'Porcelanatos y cerámicas de primeras marcas. Vigente hasta el {vigencia}.', categoria: 'Pisos y Revestimientos', imagen: '',
    tarjetas: [], vigencia: 'mensual',
  },
];

export const CONTENIDO_POR_DEFECTO: Contenido = {
  medios: MEDIOS_PAGO,
  destacada: PROMO_DESTACADA,
  banners: BANNERS,
  vidrieras: VIDRIERAS,
  mosaico: [],
  cinta: CINTA,
  legal: LEGAL,
  marcas: LOGOS_MARCAS,
};

/** Lo que viene de Shopify reemplaza al código solo si trae algo (una lista vacía no deja el sitio sin promos). */
function combinar(base: Contenido, remoto: Partial<Contenido>): Contenido {
  return {
    medios: remoto.medios?.length ? remoto.medios : base.medios,
    destacada: remoto.destacada !== undefined ? remoto.destacada : base.destacada,
    banners: remoto.banners?.length ? remoto.banners : base.banners,
    vidrieras: remoto.vidrieras?.length ? remoto.vidrieras : base.vidrieras,
    mosaico: remoto.mosaico?.length ? remoto.mosaico : base.mosaico,
    cinta: remoto.cinta?.length ? remoto.cinta : base.cinta,
    legal: remoto.legal?.trim() ? remoto.legal : base.legal,
    // Los logos de Shopify se suman a los del código y, si una marca está en los dos, ganan los de Shopify.
    marcas: { ...base.marcas, ...remoto.marcas },
  };
}

const Ctx = createContext<Contenido>(CONTENIDO_POR_DEFECTO);

export function ContenidoProvider({ children }: { children: ReactNode }) {
  const [contenido, setContenido] = useState(CONTENIDO_POR_DEFECTO);
  useEffect(() => {
    let vivo = true;
    fetch('/api/contenido')
      .then(r => (r.ok ? r.json() : null))
      .then((remoto: Partial<Contenido> | null) => { if (vivo && remoto) setContenido(combinar(CONTENIDO_POR_DEFECTO, remoto)); })
      .catch(() => { /* sin conexión o sin Shopify: queda el contenido del código */ });
    return () => { vivo = false; };
  }, []);
  return <Ctx.Provider value={contenido}>{children}</Ctx.Provider>;
}

/** Logo de la marca, o undefined si no está cargado en Shopify. */
export function useLogoMarca(nombre: string | undefined) {
  const { marcas } = useContext(Ctx);
  return nombre ? marcas[claveMarca(nombre)] : undefined;
}

/** Contenido con las promos y banners vencidos ya filtrados (las mensuales nunca vencen). */
export function useContenido() {
  const c = useContext(Ctx);
  return {
    ...c,
    medios: c.medios.filter(m => estaVigente(m)),
    destacada: c.destacada && estaVigente(c.destacada) ? c.destacada : null,
    banners: c.banners.filter(b => estaVigente(b)),
    vidrieras: c.vidrieras.filter(v => estaVigente(v)),
    mosaico: c.mosaico.filter(b => estaVigente(b)),
  };
}
