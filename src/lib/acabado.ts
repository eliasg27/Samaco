// Acabado de un producto, leído del nombre (PalJet no lo manda aparte). Qué se busca depende de la subcategoría: en
// grifería y accesorios es el color del metal; en sanitarios, el color; en pisos, si es pulido o mate. En el resto
// ("Latex blanco", "Pastina negra") no se busca: ahí es un color, no un acabado.
import type { Product } from '../types';

type Regla = [nombre: string, patron: RegExp];

// Gana la primera: "Cromo Negro" es negro; "Alum Cromo" es cromo.
const METAL: Regla[] = [
  ['Negro', /\b(negr[oa]|black|ng)\b/i],
  ['Dorado', /\b(dorad[oa]|gold|oro)\b/i],
  ['Cobre', /\b(cobre|copper|rose)\b/i],
  ['Níquel', /\b(niquel|níquel|nickel|peltre)\b/i],
  ['Acero', /\b(ac-?inox|inox|acero|steel)\b/i],
  ['Cromo', /\b(cromo|cromad[oa]|chrome|cro?)\b/i],
  ['Blanco', /\b(blanc[oa]|bco|white)\b/i],
];
const LOZA: Regla[] = [
  ['Negro', /\b(negr[oa]|black|ng)\b/i],
  ['Gris', /\b(gris|grey)\b/i],
  ['Beige', /\b(beige|vainilla)\b/i],
  ['Blanco', /\b(blanc[oa]|bco|bc|white)\b/i],
];
const PISO: Regla[] = [
  ['Pulido', /\b(pulid[oa]|pul|polido|polished|brillante|gloss|lux)\b/i],
  ['Satinado', /\b(satinad[oa]|satin)\b/i],
  ['Mate', /\b(mate|matte?|nat|natural)\b/i],
];

const REGLAS: [subcategoria: RegExp, reglas: Regla[]][] = [
  [/^(griferia|kits-y-repuestos|accesorios-de-bano|perfiles)/, METAL],
  [/^(inodoros|bidets|bachas|depositos|asientos|baneras|conjuntos)/, LOZA],
  [/^(porcelanatos|ceramicas|revestimientos|mallas|bordes)/, PISO],
];

export function acabadoDe(p: Pick<Product, 'name' | 'sub'>): string | undefined {
  const reglas = REGLAS.find(([sub]) => sub.test(p.sub ?? ''))?.[1];
  return reglas?.find(([, patron]) => patron.test(p.name))?.[0];
}

/**
 * Acabados de un listado con su cantidad, del más común al menos, para el filtro. Vacío si no sirve para elegir: hay uno
 * solo, o la mayoría de los nombres no lo dice (en porcelanatos, 7 de cada 10) y filtrar escondería productos que sí son.
 */
export function acabadosDe(lista: Product[]): { nombre: string; cantidad: number }[] {
  const cuenta = new Map<string, number>();
  for (const p of lista) {
    const a = acabadoDe(p);
    if (a) cuenta.set(a, (cuenta.get(a) ?? 0) + 1);
  }
  const conocidos = [...cuenta.values()].reduce((a, n) => a + n, 0);
  if (cuenta.size < 2 || conocidos < lista.length / 2) return [];
  return [...cuenta].map(([nombre, cantidad]) => ({ nombre, cantidad })).sort((a, b) => b.cantidad - a.cantidad);
}
