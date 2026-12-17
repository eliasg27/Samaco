// Familias: PalJet manda un producto por cada color y medida ("PASTINA KLAUKOL IMPERMEABLE BLENDA X 5KG").
// En Shopify siguen separados (cada uno con su código, precio y stock); el sitio los junta en una sola tarjeta y en la
// ficha se eligen color y medida. Los datos son los metafields samaco.familia / color / medida (scripts/familias.mjs).
import type { Product } from '../types';
import { slugify } from './slug';

export const mismaFamilia = (a?: string, b?: string) => Boolean(a && b && slugify(a) === slugify(b));

/**
 * Palabras del nombre de la familia para buscar a sus productos por título (Shopify no busca por metafield).
 * Con tildes y ñ como están: la búsqueda de Shopify no encuentra "Bañera" si se le pide "banera".
 * Lo que va después de " · " no se busca: sirve para separar familias cuyo nombre en PalJet viene abreviado
 * ("Reja Casal con Marco para Piso · Liviana" agrupa los "… Liv.cro"); la familia exacta se filtra después.
 */
export const palabrasFamilia = (familia: string) =>
  familia.split('·')[0].toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(p => [...p].length >= 3);

const UNIDADES: Record<string, number> = { g: 1, gr: 1, kg: 1000, ml: 1, cc: 1, l: 1000, lt: 1000, lts: 1000, litros: 1000, cm: 1, m: 100 };
/** "5 kg" → 5000: sirve para ordenar las medidas de menor a mayor. */
const tamano = (medida: string) => {
  const m = /(\d+(?:[.,]\d+)?)\s*([a-z]*)/i.exec(medida);
  return m ? Number(m[1].replace(',', '.')) * (UNIDADES[m[2].toLowerCase()] ?? 1) : Infinity;
};

const unicos = (valores: (string | undefined)[]) => [...new Set(valores.filter((v): v is string => Boolean(v)))];
export const coloresDe = (lista: Product[]) => unicos(lista.map(p => p.color)).sort((a, b) => a.localeCompare(b, 'es'));
export const medidasDe = (lista: Product[]) => unicos(lista.map(p => p.medida)).sort((a, b) => tamano(a) - tamano(b) || a.localeCompare(b, 'es'));

const hayStock = (p: Product) => p.stockStatus !== 'out_of_stock';
const conFoto = (p: Product) => p.image !== '/sin-foto.svg';

/** Una tarjeta para toda la familia: precio de la opción más barata con stock y la primera foto que haya. */
function tarjeta(lista: Product[]): Product {
  const base = [...lista].sort((a, b) => Number(hayStock(b)) - Number(hayStock(a)) || a.cashPrice - b.cashPrice)[0];
  const colores = coloresDe(lista);
  const medidas = medidasDe(lista);
  // Si todas comparten el color o la medida (p. ej. buscando "blenda"), se dice en el nombre.
  const nombre = [base.familia, colores.length === 1 && colores[0], medidas.length === 1 && medidas[0]].filter(Boolean).join(' ');
  return {
    ...base,
    name: nombre,
    image: conFoto(base) ? base.image : lista.find(conFoto)?.image ?? base.image,
    grupo: { colores, medidas, desde: lista.some(p => p.cashPrice !== base.cashPrice) },
  };
}

/** Junta los productos de una misma familia, en el lugar del primero. Los que no tienen familia quedan igual. */
export function agruparFamilias(lista: Product[]): Product[] {
  const familias = new Map<string, Product[]>();
  for (const p of lista) {
    const clave = p.familia ? slugify(p.familia) : p.id;
    familias.set(clave, [...(familias.get(clave) ?? []), p]);
  }
  return [...familias.values()].map(g => (g.length > 1 ? tarjeta(g) : g[0]));
}

/** Producto al que lleva elegir otro color: con la misma medida si existe; si no, la más chica con stock. */
export function alElegirColor(lista: Product[], actual: Product, color: string): Product | undefined {
  const delColor = lista.filter(p => p.color === color);
  return delColor.find(p => p.medida === actual.medida)
    ?? [...delColor].sort((a, b) => Number(hayStock(b)) - Number(hayStock(a)) || tamano(a.medida ?? '') - tamano(b.medida ?? ''))[0];
}

/** Producto con esa medida y el color actual, o undefined si esa combinación no existe. */
export const alElegirMedida = (lista: Product[], actual: Product, medida: string) =>
  lista.find(p => p.medida === medida && p.color === actual.color);
