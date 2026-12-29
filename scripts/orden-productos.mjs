// Orden comercial de los productos del sitio (criterio en docs/orden-productos.md).
//
//   node scripts/orden-productos.mjs             → solo calcula y escribe docs/orden-productos-lista.md
//   node scripts/orden-productos.mjs --aplicar   → además lo carga en Shopify:
//       · cada colección con productos activos pasa a orden MANUAL y se reordena (categorías y subcategorías del sitio);
//       · el metafield `samaco.orden` (número) de cada producto activo da el orden del catálogo completo (/categorias).
//
// Correrlo de nuevo cuando entren productos nuevos (en una colección manual, lo nuevo queda al final).
import { writeFileSync } from 'node:fs';
import { admin } from './shopify-admin.mjs';

const aplicar = process.argv.includes('--aplicar');

// ── Criterio ────────────────────────────────────────────────────────────────

/**
 * Orden de los grupos en el catálogo completo y de las subcategorías dentro de cada grupo. El peso es cuántos lugares
 * ocupa el grupo en cada vuelta del intercalado (peso 2 = aparece el doble). Lo de peso 0 va al final del catálogo.
 * Agua y calefacción tiene peso 2 en verano (dic-mar): tanques y bombas son de temporada (supuesto, sin datos de ventas).
 */
const VERANO = [11, 0, 1, 2].includes(new Date().getMonth());
const GRUPOS = [
  ['Sanitarios', 2, ['inodoros', 'conjuntos-de-bano', 'depositos', 'bidets', 'bachas-y-lavatorios', 'baneras-y-duchas', 'asientos-y-tapas']],
  ['Griferías', 2, ['kits-y-repuestos-de-griferia', 'griferia-de-lavatorio', 'griferia-de-ducha', 'griferia-de-cocina', 'griferia-de-bidet']],
  ['Pisos y revestimientos', 2, ['porcelanatos', 'ceramicas', 'revestimientos-de-pared', 'pisos-flotantes', 'mallas-y-mosaicos', 'bordes-y-exterior', 'perfiles-guardas-y-zocalos']],
  ['Agua y calefacción', VERANO ? 2 : 1, ['tanques', 'bombas', 'termotanques', 'calefaccion', 'rejas-valvulas-y-desagues', 'canos-y-conexiones']],
  // Adhesivos y pastinas: 5 de los 10 "más vendidos" de Hipercerámico son adhesivos. Se compran con el piso.
  ['Colocación', 1, ['adhesivos-y-cementos', 'pastinas', 'impermeabilizantes']],
  ['Cocina', 1, ['piletas', 'griferia-de-cocina', 'anafes-hornos-y-campanas', 'accesorios-para-piletas', 'electrodomesticos']],
  ['Baño', 1, ['vanitorys-y-muebles', 'espejos', 'accesorios-de-bano']],
  ['Construcción', 1, ['construccion-en-seco', 'pinturas-y-enduidos']],
  // Tornillos y tacos: se compran junto con otra cosa, no se eligen desde el catálogo.
  ['Al final', 0, ['tornilleria']],
];

/**
 * Demanda del mercado: líneas que los competidores de Mendoza ponen primero en sus listados, combos y "más vendidos"
 * (relevamiento del 29/12/2026 en docs/orden-productos.md). Alta = aparece arriba en dos o más sitios.
 */
const DEMANDA_ALTA = /\b(andina|bari|italiana|capea|m[oó]naco|arizona|pampa|newport|portland|pl[aá]tano|tector|adhesivo)\b/i;
const DEMANDA_MEDIA = /\b(coral|l20|atlas|victoria|kansas|puelo|antinor|maceio|duetto|proa|veneciano|multicapa|tricapa|presurizador)\b/i;

/**
 * Precio contra la competencia (precio de transferencia de Samaco, 15% OFF, contra el de Victor Gullo e Hipercerámico,
 * 10% OFF), en los productos equivalentes que se pudieron comparar. Es por marca/rubro porque el patrón se repite.
 * Solo suma, nunca resta: FV (+13%) y las cerámicas San Lorenzo/Scop (+5% a +11%) salen más caras al contado, pero
 * Samaco tiene la mejor financiación del mercado y eso lo compensa (decisión de Samaco, 29/12/2026).
 */
function precioVsCompetencia(p) {
  if (/^ROCA/i.test(p.vendor)) return [10, 'más barato que la competencia'];      // Capea -10%, Roca bidet -9% a -35%
  return [0, null];
}

const MARCA_LIDER = /^(FV|FERRUM|ROCA|SAN LORENZO|CANTERAS|ROTOPLAS|RHEEM|KLAUKOL|PEIRANO|HOLCIM)/i;
const MARCA_CONOCIDA = /^(VASSER|SCOP|DELTA|VITE|TINACOS|SAIAR|ROWA|SENORIAL|CARMELO|MOLDUMET|NIVEL 1|MARRELLO|EL SIMETRICO)/i;
/** Complementos (el nombre empieza así): van después del producto principal de su subcategoría. */
const COMPLEMENTO = /^(soporte|filtro|control|flotante|tapa|columna|repuesto)\b/i;

const r1 = (n) => Math.round(n * 10) / 10;

/**
 * Puntaje dentro de la subcategoría. Pesos, de mayor a menor:
 *   ventas reales de Samaco (+25 si se vendió online; hoy hay muy pocos pedidos, PalJet daría más),
 *   demanda del mercado (+20 alta / +12 media), precio contra la competencia (+10 a -8), stock (0 a +15),
 *   precio dentro de la subcategoría (+12 medio, +8 entrada), marca (+8 líder / +4 conocida).
 *   Restan: complemento -15, 2da calidad -5, 2 unidades o menos cuando otros tienen bastante más -10.
 */
function puntaje(p, sub) {
  const pre = sub.precios;
  const precio = Number(p.priceRangeV2.minVariantPrice.amount);
  const stock = p.totalInventory ?? 0;
  const razones = [];
  let s = 0;

  const vendidos = VENDIDOS.get(p.id) ?? 0;
  if (vendidos) { s += 25; razones.push(`vendido online (${vendidos})`); }

  if (DEMANDA_ALTA.test(p.title)) { s += 20; razones.push('demanda alta'); }
  else if (DEMANDA_MEDIA.test(p.title)) { s += 12; razones.push('demanda media'); }

  const [vsComp, porQue] = precioVsCompetencia(p);
  s += vsComp;
  if (porQue) razones.push(porQue);

  if (COMPLEMENTO.test(p.title)) { s -= 15; razones.push('complemento'); }
  if (/2da calidad/i.test(p.title)) { s -= 5; razones.push('2da calidad'); }

  // Stock relativo a la subcategoría: lo que Samaco compra en volumen es lo que rota.
  const rel = sub.stockMax ? Math.log1p(stock) / Math.log1p(sub.stockMax) : 0;
  s += 15 * rel;
  if (stock <= 2 && sub.stockMax > 10) { s -= 10; razones.push('poco stock'); }

  // Precio: los competidores abren con precios de entrada y medios; lo más caro va después.
  const pct = pre.length > 1 ? pre.filter((x) => x < precio).length / (pre.length - 1) : 0.5;
  if (pct <= 0.1) { s += 8; razones.push('precio de entrada'); }
  else if (pct <= 0.6) { s += 12; razones.push('precio medio'); }
  else if (pct <= 0.85) s += 5;
  else razones.push('gama alta');

  if (MARCA_LIDER.test(p.vendor)) { s += 8; razones.push('marca líder'); }
  else if (MARCA_CONOCIDA.test(p.vendor)) s += 4;

  return { s: r1(s), razones };
}

// ── Datos ───────────────────────────────────────────────────────────────────

const prods = [];
for (let after = null; ;) {
  const d = await admin(`query($a: String) { products(first: 250, after: $a, query: "status:active") {
    pageInfo { hasNextPage endCursor }
    nodes { id title vendor tags totalInventory productType priceRangeV2 { minVariantPrice { amount } }
            orden: metafield(namespace: "samaco", key: "orden") { value } } } }`, { a: after });
  prods.push(...d.products.nodes);
  if (!d.products.pageInfo.hasNextPage) break;
  after = d.products.pageInfo.endCursor;
}

/**
 * Junta listas ya ordenadas (una por subcategoría) por puntaje, restando REPITE por cada producto anterior de la misma
 * subcategoría: el primer scroll muestra variedad, pero un producto flojo no sube solo por ser de otra subcategoría.
 * `bonos`: cuánto suma cada lista (en el catálogo completo, según el peso de su grupo).
 */
const REPITE = 12;
function mezclar(listas, bonos = listas.map(() => 0)) {
  return listas.flatMap((l, i) => l.map((p, j) => ({ p, e: p.s + bonos[i] - REPITE * j })))
    .sort((a, b) => b.e - a.e || b.p.s - a.p.s).map((x) => x.p);
}

// Ventas reales del sitio (pedidos de Shopify que no son de prueba ni cancelados).
const VENDIDOS = new Map();
for (let after = null; ;) {
  const d = await admin(`query($a: String) { orders(first: 100, after: $a) { pageInfo { hasNextPage endCursor }
    nodes { test cancelledAt lineItems(first: 50) { nodes { quantity product { id } } } } } }`, { a: after });
  for (const o of d.orders.nodes) {
    if (o.test || o.cancelledAt) continue;
    for (const l of o.lineItems.nodes) if (l.product) VENDIDOS.set(l.product.id, (VENDIDOS.get(l.product.id) ?? 0) + l.quantity);
  }
  if (!d.orders.pageInfo.hasNextPage) break;
  after = d.orders.pageInfo.endCursor;
}

const subDe = (p) => p.tags.find((t) => t.startsWith('sub:'))?.slice(4) ?? 'sin-subcategoria';
const porSub = new Map();
for (const p of prods) porSub.set(subDe(p), [...(porSub.get(subDe(p)) ?? []), p]);

const rankSub = new Map(); // handle de subcategoría → productos ordenados
for (const [handle, lista] of porSub) {
  const sub = {
    handle,
    precios: lista.map((p) => Number(p.priceRangeV2.minVariantPrice.amount)).sort((a, b) => a - b),
    stockMax: Math.max(0, ...lista.map((p) => p.totalInventory ?? 0)),
  };
  for (const p of lista) Object.assign(p, puntaje(p, sub));
  rankSub.set(handle, lista.sort((a, b) => b.s - a.s || a.title.localeCompare(b.title)));
}

// Catálogo completo: cada grupo intercala sus subcategorías; los grupos se intercalan entre sí según su peso.
const enGrupo = new Set();
const subsDeGrupo = GRUPOS.map(([, , subs]) => subs.filter((h) => rankSub.has(h) && !enGrupo.has(h) && enGrupo.add(h)));
const porGrupo = subsDeGrupo.map((subs) => mezclar(subs.map((h) => rankSub.get(h))));
const sueltas = [...rankSub.keys()].filter((h) => !enGrupo.has(h));
if (sueltas.length) { subsDeGrupo.push(sueltas); porGrupo.push(mezclar(sueltas.map((h) => rankSub.get(h)))); }
const pesosGrupo = GRUPOS.map(([, peso]) => peso);
const finales = porGrupo.filter((_, i) => pesosGrupo[i] === 0).flat();
if (sueltas.length) pesosGrupo.push(1);
// Peso del grupo → bono: 2 = +10, 1 = +4.
const bonoDe = (peso) => (peso >= 2 ? 6 : 4);
const conPeso = subsDeGrupo.flatMap((subs, i) => (pesosGrupo[i] > 0 ? subs.map((h) => [rankSub.get(h), bonoDe(pesosGrupo[i])]) : []));
const global = [...mezclar(conPeso.map(([l]) => l), conPeso.map(([, b]) => b)), ...finales];
global.forEach((p, i) => { p.pos = i + 1; });

// ── Informe ────────────────────────────────────────────────────────────────

const pesos = (n) => '$' + Math.round(n).toLocaleString('es-AR');
const md = ['# Orden de productos — lista generada', '',
  `Generada por \`scripts/orden-productos.mjs\` el ${new Date().toISOString().slice(0, 10)} con ${prods.length} productos activos. Criterio en [orden-productos.md](orden-productos.md).`, '',
  '## Catálogo completo (primeros 40)', '', '| # | Producto | Marca | Precio | Stock | Por qué |', '|---|---|---|---|---|---|',
  ...global.slice(0, 40).map((p) => `| ${p.pos} | ${p.title} | ${p.vendor} | ${pesos(p.priceRangeV2.minVariantPrice.amount)} | ${p.totalInventory} | ${p.razones.join(', ')} |`), '',
  ...GRUPOS.flatMap(([grupo], i) => porGrupo[i]?.length ? [`## ${grupo} (primeros 10 de ${porGrupo[i].length})`, '', '| # | Producto | Marca | Precio | Stock | Puntaje | Por qué |', '|---|---|---|---|---|---|---|',
    ...porGrupo[i].slice(0, 10).map((p, j) => `| ${j + 1} | ${p.title} | ${p.vendor} | ${pesos(p.priceRangeV2.minVariantPrice.amount)} | ${p.totalInventory} | ${p.s} | ${p.razones.join(', ')} |`), ''] : []),
  '# Detalle por subcategoría', ''];
for (const [, , subs] of GRUPOS) for (const h of subs) {
  if (!rankSub.has(h) || md.includes(`## ${h}`)) continue;
  md.push(`## ${h}`, '', '| # | Producto | Marca | Precio | Stock | Puntaje | Por qué |', '|---|---|---|---|---|---|---|',
    ...rankSub.get(h).map((p, i) => `| ${i + 1} | ${p.title} | ${p.vendor} | ${pesos(p.priceRangeV2.minVariantPrice.amount)} | ${p.totalInventory} | ${p.s} | ${p.razones.join(', ')} |`), '');
}
writeFileSync(new URL('../docs/orden-productos-lista.md', import.meta.url), md.join('\n'));
console.log(`${prods.length} productos activos en ${rankSub.size} subcategorías. Lista en docs/orden-productos-lista.md`);
console.log('Primeros 12 del catálogo:', global.slice(0, 12).map((p) => p.title).join(' · '));

if (!aplicar) {
  console.log('No se escribió nada en Shopify (usar --aplicar).');
  process.exit(0);
}

// ── Aplicar ─────────────────────────────────────────────────────────────────

// 1) Metafield samaco.orden (catálogo completo).
const { metafieldDefinitions } = await admin('{ metafieldDefinitions(first: 50, ownerType: PRODUCT, namespace: "samaco") { nodes { key } } }');
if (!metafieldDefinitions.nodes.some((n) => n.key === 'orden')) {
  const { metafieldDefinitionCreate: r } = await admin(
    'mutation($d: MetafieldDefinitionInput!) { metafieldDefinitionCreate(definition: $d) { userErrors { message } } }',
    { d: { namespace: 'samaco', key: 'orden', name: 'Orden en el catálogo', description: 'Lo carga scripts/orden-productos.mjs. Menor = más arriba.', type: 'number_integer', ownerType: 'PRODUCT', access: { storefront: 'PUBLIC_READ' } } });
  if (r.userErrors.length) throw new Error(r.userErrors.map((e) => e.message).join('; '));
  console.log('+ definición samaco.orden');
}
const campos = global.filter((p) => p.orden?.value !== String(p.pos))
  .map((p) => ({ ownerId: p.id, namespace: 'samaco', key: 'orden', type: 'number_integer', value: String(p.pos) }));
for (let i = 0; i < campos.length; i += 25) {
  const { metafieldsSet: r } = await admin('mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }', { m: campos.slice(i, i + 25) });
  if (r.userErrors.length) throw new Error(r.userErrors.map((e) => e.message).join('; '));
}
console.log(`samaco.orden: ${campos.length} actualizados.`);

// 2) Colecciones: orden manual con los activos arriba, en el orden calculado.
const cols = [];
for (let after = null; ;) {
  const d = await admin(`query($a: String) { collections(first: 100, after: $a) { pageInfo { hasNextPage endCursor }
    nodes { id handle sortOrder } } }`, { a: after });
  cols.push(...d.collections.nodes);
  if (!d.collections.pageInfo.hasNextPage) break;
  after = d.collections.pageInfo.endCursor;
}
const activos = new Set(prods.map((p) => p.id));
for (const col of cols) {
  const ids = [];
  for (let after = null; ;) {
    const d = await admin(`query($id: ID!, $a: String) { collection(id: $id) { products(first: 250, after: $a) {
      pageInfo { hasNextPage endCursor } nodes { id } } } }`, { id: col.id, a: after });
    ids.push(...d.collection.products.nodes.map((n) => n.id));
    if (!d.collection.products.pageInfo.hasNextPage) break;
    after = d.collection.products.pageInfo.endCursor;
  }
  const dentro = new Set(ids.filter((id) => activos.has(id)));
  if (!dentro.size) continue;
  // Orden: el de su subcategoría si es una sola; si mezcla varias, intercaladas como en el catálogo completo.
  const deSub = [...rankSub.entries()].filter(([, l]) => l.some((p) => dentro.has(p.id)));
  let orden;
  if (deSub.length === 1) orden = deSub[0][1].filter((p) => dentro.has(p.id));
  else {
    const prioridad = GRUPOS.flatMap(([, , s]) => s);
    deSub.sort(([a], [b]) => (prioridad.indexOf(a) + 1 || 999) - (prioridad.indexOf(b) + 1 || 999));
    const alFinal = new Set(GRUPOS.filter(([, peso]) => peso === 0).flatMap(([, , subs]) => subs));
    const de = (lista) => lista.map(([, l]) => l.filter((p) => dentro.has(p.id)));
    orden = [...mezclar(de(deSub.filter(([h]) => !alFinal.has(h)))), ...de(deSub.filter(([h]) => alFinal.has(h))).flat()];
  }
  if (col.sortOrder !== 'MANUAL') {
    const { collectionUpdate: r } = await admin('mutation($c: CollectionInput!) { collectionUpdate(input: $c) { userErrors { message } } }',
      { c: { id: col.id, sortOrder: 'MANUAL' } });
    if (r.userErrors.length) throw new Error(`${col.handle}: ${r.userErrors.map((e) => e.message).join('; ')}`);
  }
  const moves = orden.map((p, i) => ({ id: p.id, newPosition: String(i) }));
  for (let i = 0; i < moves.length; i += 250) {
    const { collectionReorderProducts: r } = await admin(
      'mutation($id: ID!, $m: [MoveInput!]!) { collectionReorderProducts(id: $id, moves: $m) { userErrors { message } } }',
      { id: col.id, m: moves.slice(i, i + 250) });
    if (r.userErrors.length) throw new Error(`${col.handle}: ${r.userErrors.map((e) => e.message).join('; ')}`);
  }
  console.log(`${col.handle.padEnd(32)} ${col.sortOrder === 'MANUAL' ? '' : `(${col.sortOrder} → MANUAL) `}${orden.length} ordenados`);
}
console.log('Listo. Shopify tarda unos segundos en aplicar el reordenamiento.');
