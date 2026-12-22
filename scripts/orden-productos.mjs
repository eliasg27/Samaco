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
 */
const GRUPOS = [
  ['Sanitarios', 2, ['inodoros', 'conjuntos-de-bano', 'depositos', 'bidets', 'bachas-y-lavatorios', 'baneras-y-duchas', 'asientos-y-tapas']],
  ['Griferías', 2, ['kits-y-repuestos-de-griferia', 'griferia-de-lavatorio', 'griferia-de-ducha', 'griferia-de-cocina', 'griferia-de-bidet']],
  ['Pisos y revestimientos', 2, ['porcelanatos', 'ceramicas', 'revestimientos-de-pared', 'pisos-flotantes', 'mallas-y-mosaicos', 'bordes-y-exterior', 'perfiles-guardas-y-zocalos']],
  ['Agua y calefacción', 1, ['tanques', 'termotanques', 'bombas', 'calefaccion', 'rejas-valvulas-y-desagues', 'canos-y-conexiones']],
  ['Cocina', 1, ['piletas', 'griferia-de-cocina', 'anafes-hornos-y-campanas', 'accesorios-para-piletas', 'electrodomesticos']],
  ['Baño', 1, ['vanitorys-y-muebles', 'espejos', 'accesorios-de-bano']],
  ['Construcción', 1, ['adhesivos-y-cementos', 'pastinas', 'impermeabilizantes', 'construccion-en-seco', 'pinturas-y-enduidos']],
  // Tornillos y tacos: se compran junto con otra cosa, no se eligen desde el catálogo.
  ['Al final', 0, ['tornilleria']],
];

/** Marcas que más empujan los competidores de Mendoza (Hipercerámico, Victor Gullo, Easy, Blaisten) y que Samaco tiene. */
const MARCA_LIDER = /^(FV|FERRUM|ROCA|SAN LORENZO|CANTERAS|ROTOPLAS|RHEEM|KLAUKOL|PEIRANO)/i;
const MARCA_CONOCIDA = /^(VASSER|SCOP|DELTA|VITE|TINACOS|SAIAR|ROWA|SENORIAL|CARMELO|MOLDUMET|NIVEL 1|MARRELLO|EL SIMETRICO)/i;
/** Líneas que la gente busca por nombre (y que los competidores ponen en sus combos y destacados). */
const LINEA_ICONO = /\b(andina|bari|capea|italiana|m[oó]naco|arizona|atlas|l20|pampa|kansas|puelo|proa|portland|maceio|antinor|multicapa|tricapa)\b/i;
/** Complementos (el nombre empieza así): van después del producto principal de su subcategoría. */
const COMPLEMENTO = /^(soporte|filtro|control|flotante|tapa|columna|repuesto)\b/i;

const r1 = (n) => Math.round(n * 10) / 10;

function puntaje(p, sub) {
  const pre = sub.precios;
  const precio = Number(p.priceRangeV2.minVariantPrice.amount);
  const stock = p.totalInventory ?? 0;
  const razones = [];
  let s = 0;

  if (MARCA_LIDER.test(p.vendor)) { s += 25; razones.push('marca líder'); }
  else if (MARCA_CONOCIDA.test(p.vendor)) { s += 12; razones.push('marca conocida'); }
  else s += 4;

  if (LINEA_ICONO.test(p.title)) { s += 15; razones.push('línea de alta búsqueda'); }
  if (COMPLEMENTO.test(p.title)) { s -= 15; razones.push('complemento'); }
  if (/2da calidad/i.test(p.title)) { s -= 5; razones.push('2da calidad'); }

  // Stock relativo a la subcategoría: lo que Samaco compra en volumen es lo que rota. Con 2 o menos (en una subcategoría
  // donde otros tienen bastante más), no encabeza.
  const rel = sub.stockMax ? Math.log1p(stock) / Math.log1p(sub.stockMax) : 0;
  s += 20 * rel;
  if (stock <= 2 && sub.stockMax > 10) { s -= 10; razones.push('poco stock'); }

  // Precio: los competidores abren con precios de entrada y medios; lo más caro va después.
  const pct = pre.length > 1 ? pre.filter((x) => x < precio).length / (pre.length - 1) : 0.5;
  if (pct <= 0.1) { s += 10; razones.push('precio de entrada'); }
  else if (pct <= 0.6) { s += 15; razones.push('precio medio'); }
  else if (pct <= 0.85) s += 6;
  else razones.push('gama alta');

  return { s: r1(s), razones };
}

/** Intercala listas ya ordenadas (una por subcategoría) tomando de a una, en el orden dado: el primer scroll muestra variedad. */
function intercalar(listas, pesos = listas.map(() => 1)) {
  const colas = listas.map((l) => [...l]);
  const out = [];
  while (colas.some((c) => c.length)) {
    colas.forEach((c, i) => { for (let k = 0; k < pesos[i] && c.length; k++) out.push(c.shift()); });
  }
  return out;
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
const porGrupo = GRUPOS.map(([, , subs]) => intercalar(subs.filter((h) => rankSub.has(h) && !enGrupo.has(h) && enGrupo.add(h)).map((h) => rankSub.get(h))));
const sueltas = [...rankSub.keys()].filter((h) => !enGrupo.has(h));
if (sueltas.length) porGrupo.push(intercalar(sueltas.map((h) => rankSub.get(h))));
const pesosGrupo = GRUPOS.map(([, peso]) => peso);
const finales = porGrupo.filter((_, i) => pesosGrupo[i] === 0).flat();
if (sueltas.length) pesosGrupo.push(1);
const global = [...intercalar(porGrupo.filter((_, i) => pesosGrupo[i] > 0), pesosGrupo.filter((p) => p > 0)), ...finales];
global.forEach((p, i) => { p.pos = i + 1; });

// ── Informe ────────────────────────────────────────────────────────────────

const pesos = (n) => '$' + Math.round(n).toLocaleString('es-AR');
const md = ['# Orden de productos — lista generada', '',
  `Generada por \`scripts/orden-productos.mjs\` el ${new Date().toISOString().slice(0, 10)} con ${prods.length} productos activos. Criterio en [orden-productos.md](orden-productos.md).`, '',
  '## Catálogo completo (primeros 40)', '', '| # | Producto | Marca | Precio | Stock |', '|---|---|---|---|---|',
  ...global.slice(0, 40).map((p) => `| ${p.pos} | ${p.title} | ${p.vendor} | ${pesos(p.priceRangeV2.minVariantPrice.amount)} | ${p.totalInventory} |`), ''];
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
    orden = [...intercalar(de(deSub.filter(([h]) => !alFinal.has(h)))), ...de(deSub.filter(([h]) => alFinal.has(h))).flat()];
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
