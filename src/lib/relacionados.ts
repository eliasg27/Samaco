// Productos relacionados de la ficha, en dos bloques:
//   complementos = lo que hace falta además (un porcelanato lleva adhesivo y pastina; un inodoro, depósito y asiento).
//   similares    = alternativas del mismo tipo y de precio parecido.
// Los que se elijan a mano en Shopify (app Search & Discovery → productos complementarios) van siempre primero.
import type { Product } from '../types';
import { acabadoDe } from './acabado';
import { agruparFamilias, mismaFamilia } from './familia';
import { slugify } from './slug';

export interface Relacionados { complementos: Product[]; similares: Product[] }

/** Cuántas tarjetas por bloque. */
const TOPE = 4;

/** Subcategoría (tag `sub:…`) → las que la completan, de la más necesaria a la menos. */
const COMPLEMENTOS: Record<string, string[]> = {
  // Baño
  'inodoros': ['depositos', 'asientos-y-tapas', 'bidets', 'bachas-y-lavatorios'],
  'depositos': ['inodoros', 'asientos-y-tapas', 'bidets'],
  'asientos-y-tapas': ['inodoros', 'bidets', 'depositos'],
  'bidets': ['griferia-de-bidet', 'inodoros', 'asientos-y-tapas', 'bachas-y-lavatorios'],
  'bachas-y-lavatorios': ['griferia-de-lavatorio', 'espejos', 'inodoros', 'bidets'],
  'conjuntos-de-bano': ['griferia-de-lavatorio', 'griferia-de-ducha', 'accesorios-de-bano', 'espejos'],
  'baneras-y-duchas': ['griferia-de-ducha', 'accesorios-de-bano', 'griferia-de-lavatorio'],
  'vanitorys-y-muebles': ['griferia-de-lavatorio', 'espejos', 'accesorios-de-bano'],
  'espejos': ['vanitorys-y-muebles', 'griferia-de-lavatorio', 'accesorios-de-bano'],
  'accesorios-de-bano': ['griferia-de-lavatorio', 'griferia-de-ducha', 'espejos'],
  'griferia-de-lavatorio': ['griferia-de-bidet', 'griferia-de-ducha', 'accesorios-de-bano', 'bachas-y-lavatorios'],
  'griferia-de-bidet': ['griferia-de-lavatorio', 'griferia-de-ducha', 'accesorios-de-bano', 'bidets'],
  'griferia-de-ducha': ['griferia-de-lavatorio', 'griferia-de-bidet', 'accesorios-de-bano', 'baneras-y-duchas'],
  // Cocina
  'griferia-de-cocina': ['piletas', 'accesorios-para-piletas'],
  'piletas': ['griferia-de-cocina', 'accesorios-para-piletas'],
  'accesorios-para-piletas': ['piletas', 'griferia-de-cocina'],
  'anafes-hornos-y-campanas': ['electrodomesticos', 'piletas', 'griferia-de-cocina'],
  'electrodomesticos': ['anafes-hornos-y-campanas'],
  // Pisos
  'porcelanatos': ['adhesivos-y-cementos', 'pastinas', 'perfiles-guardas-y-zocalos'],
  'ceramicas': ['adhesivos-y-cementos', 'pastinas', 'perfiles-guardas-y-zocalos'],
  'revestimientos-de-pared': ['adhesivos-y-cementos', 'pastinas', 'perfiles-guardas-y-zocalos'],
  'mallas-y-mosaicos': ['adhesivos-y-cementos', 'pastinas', 'ceramicas'],
  'bordes-y-exterior': ['adhesivos-y-cementos', 'pastinas'],
  'pisos-flotantes': ['perfiles-guardas-y-zocalos'],
  'perfiles-guardas-y-zocalos': ['adhesivos-y-cementos', 'pastinas', 'porcelanatos'],
  'pastinas': ['adhesivos-y-cementos', 'porcelanatos', 'ceramicas'],
  'adhesivos-y-cementos': ['pastinas', 'impermeabilizantes'],
  'impermeabilizantes': ['pinturas-y-enduidos', 'adhesivos-y-cementos'],
  'pinturas-y-enduidos': ['impermeabilizantes'],
  'construccion-en-seco': ['tornilleria', 'pinturas-y-enduidos'],
  'tornilleria': ['construccion-en-seco'],
  // Agua
  'tanques': ['bombas', 'canos-y-conexiones'],
  'bombas': ['tanques', 'canos-y-conexiones'],
  'canos-y-conexiones': ['rejas-valvulas-y-desagues'],
  'rejas-valvulas-y-desagues': ['canos-y-conexiones'],
  'termotanques': ['canos-y-conexiones'],
};

/** Para estos complementos no sirve cualquiera de la subcategoría: en "Adhesivos y cementos" hay también desmoldante. */
const SOLO: Record<string, RegExp> = { 'adhesivos-y-cementos': /adhesivo|klaukol|tector|pegamento/i };

export const subcategoriasQueCompletan = (p: Product) => COMPLEMENTOS[p.sub ?? ''] ?? [];

// Palabras que no dicen de qué línea es el producto.
const COMUNES = new Set(`inodoro bidet lavatorio bacha deposito asiento tapa banera columna pileta griferia monocomando juego block conjunto
  mueble vanitory vanit espejo toallero percha accesorios portarollo barral ducha cocina bano mesada pared apoyo colgar embutir exterior
  largo corto alto bajo pico transferencia transf sopapa agujero agujeros agujer cierre cruz llaves piezas linea movil simple dual descarga
  para con sin blanco blanca negro negra cromo cromado gris grey beige white black ivory mate pulido brillante rectificado calidad
  porcelanato porcelanico ceramica revestimiento piso malla borde kit set nuevo new plus mini grande redondo redonda cuadrado cuadrada oval
  circular rectangular loza acero inoxidable inox vidrio madera base aluminio`.split(/\s+/));

const palabrasDeLinea = (p: Product) => {
  const marca = new Set(slugify(p.brand).split('-'));
  return new Set(slugify(p.name).split('-').filter(w => w.length >= 4 && !/\d/.test(w) && !COMUNES.has(w) && !marca.has(w)));
};
const medida = (p: Product) => /\d+(?:[.,]\d+)?\s*x\s*\d+(?:[.,]\d+)?/i.exec(p.name)?.[0].replace(/\s/g, '').toLowerCase();

/** Cuánto combina `c` con el producto de la ficha. */
function puntos(p: Product, linea: Set<string>, c: Product, porPrecio: boolean) {
  let n = 0;
  if (c.brand === p.brand) n += 3;
  if ([...palabrasDeLinea(c)].some(w => linea.has(w))) n += c.brand === p.brand ? 6 : 1;
  const acabado = acabadoDe(p);
  if (acabado && acabadoDe(c) === acabado) n += 2;
  if (c.image !== '/sin-foto.svg') n += 2;
  if (porPrecio) {
    // Por m² en los pisos: así se comparan cajas de distinto tamaño.
    const precio = (x: Product) => Math.max(1, x.cashPrice / (x.m2PorCaja ?? 1));
    n += Math.max(0, 5 - 5 * Math.abs(Math.log2(precio(c) / precio(p))));
    if (medida(p) && medida(p) === medida(c)) n += 3;
  }
  return n;
}

/** Arma los dos bloques a partir de los candidatos. `elegidos`: los complementos puestos a mano en Shopify. */
export function relacionadosDe(p: Product, candidatos: Product[], elegidos: Product[] = []): Relacionados {
  const otro = (c: Product) => c.id !== p.id && !mismaFamilia(c.familia, p.familia) && c.stockStatus !== 'out_of_stock';
  const unicos = [...new Map(candidatos.filter(otro).map(c => [c.id, c])).values()];
  const linea = palabrasDeLinea(p);
  const ordenar = (lista: Product[], porPrecio: boolean) =>
    agruparFamilias(lista).map(c => ({ c, n: puntos(p, linea, c, porPrecio) })).sort((a, b) => b.n - a.n).map(x => x.c);

  // Uno de cada subcategoría, en orden de necesidad (dos bidets no completan nada). Con una o dos, se dan opciones.
  const grupos = subcategoriasQueCompletan(p).map(sub => ordenar(unicos.filter(c => c.sub === sub && (SOLO[sub]?.test(c.name) ?? true)), false));
  const porTurnos = Array.from({ length: grupos.length > 2 ? 1 : TOPE }, (_, i) => grupos.map(g => g[i])).flat().filter(c => c !== undefined);
  const aMano = elegidos.filter(otro);
  const complementos = [...aMano, ...porTurnos.filter(c => !aMano.some(e => e.id === c.id))].slice(0, TOPE);

  const usados = new Set(complementos.map(c => c.id));
  const libres = unicos.filter(c => !usados.has(c.id));
  const delTipo = libres.filter(c => (p.sub ? c.sub === p.sub : c.category === p.category));
  return { complementos, similares: ordenar(delTipo, true).slice(0, TOPE) };
}
