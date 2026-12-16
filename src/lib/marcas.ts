// Marcas del catálogo. PalJet manda el nombre del proveedor ("CANTERAS CERRO NEGRO", "ROCA - CAPEA"): acá se pasa al
// nombre comercial, que es el que se muestra y el que arma la URL (/marcas/cerro-negro). Lo usan el sitio y la API.
import { MARCAS } from '../contenido/marcas.js';
import { slugify } from './slug.js';

export interface Marca {
  /** Slug de la URL. */
  id: string;
  nombre: string;
  /** Nombres con los que viene de PalJet (vendor en Shopify). */
  vendors: string[];
  /** Productos activos. */
  cantidad: number;
}

/** Vendors que no son una marca. */
const NO_ES_MARCA = new Set(['generico', 'prueba', 'mi-tienda', 'colores-solidos', 'perfiles-revestidos', 'marmol-veneciano', 'shapes']);

/** Nombres comerciales de marcas sin logo en MARCAS (las que sí tienen usan sus alias). */
const NOMBRES: Record<string, string> = {
  'canuelas': 'Cañuelas', 'piazza-hidrosanitarios': 'Piazza', 'portinari-cecrisa': 'Portinari', 'laminas-san-pietro': 'San Pietro',
  'imola-ceramica': 'Imola', 'ilva-ceramica': 'Ilva', 'ceramica-allpa': 'Allpa', 'holcim-minetti': 'Holcim',
  'senorial': 'Señorial', 'senorial-black': 'Señorial', 'sika-argentina': 'Sika', 'spar-faber': 'Spar', 'ceramica-cortines': 'Cortines',
  'ceramica-saltena': 'Cerámica Salteña', 'revinil-glass': 'Revinil', 'd-accord': "D'Accord", 'delta-ind-ceramica': 'Delta',
  'mirage-trade': 'Mirage', 'oriente-tecnologia': 'Oriente', 'scala-industrial-ltd': 'Scala', 'tst': 'TST', 'el-simetrico': 'El Simétrico',
  'piedrafina': 'Piedrafina', 'ips': 'IPS',
};

const DE_LOGOS = new Map(MARCAS.flatMap(m => [m.nombre, ...(m.alias ?? [])].map(n => [slugify(n), m.nombre] as const)));

/** "CANTERAS CERRO NEGRO" → "Cerro Negro". Sin regla, solo se pasa de mayúsculas a título. */
export function nombreMarca(vendor: string): string {
  const s = slugify(vendor);
  return DE_LOGOS.get(s) ?? NOMBRES[s]
    ?? (vendor === vendor.toUpperCase() ? vendor.toLowerCase().replace(/(^|[\s(-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()) : vendor);
}

/** Junta la lista de vendors (uno por producto) en marcas, por orden alfabético. */
export function agruparMarcas(vendors: string[]): Marca[] {
  const marcas = new Map<string, Marca>();
  for (const vendor of vendors) {
    if (!vendor || NO_ES_MARCA.has(slugify(vendor))) continue;
    const nombre = nombreMarca(vendor);
    const id = slugify(nombre);
    const m = marcas.get(id) ?? { id, nombre, vendors: [], cantidad: 0 };
    if (!m.vendors.includes(vendor)) m.vendors.push(vendor);
    m.cantidad++;
    marcas.set(id, m);
  }
  return [...marcas.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}
