/**
 * Árbol de categorías del sitio.
 *
 * - Categoría    = colección automática por tipo de producto (el rubro).
 * - Subcategoría = colección automática por la etiqueta `sub:<handle>`, que este script pone según el nombre.
 *
 *   node --env-file=.env.local scripts/categorias.mjs            → solo lista (no escribe nada)
 *   node --env-file=.env.local scripts/categorias.mjs --aplicar  → pone etiquetas y crea las colecciones que falten
 *
 * Correrlo de nuevo cuando entren productos nuevos. Las colecciones nacen SIN publicar y fuera del menú: se publican
 * en el canal Headless y se enlazan en el menú "Categorias sitio" a mano, cuando Samaco aprueba el árbol.
 */
import { writeFileSync } from 'node:fs';
import { admin } from './shopify-admin.mjs';

const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Rubros mal puestos: [rubro actual, nombre, rubro correcto]. Solo corrige esos casos. */
const CORRECCIONES = [
  [/^Pisos/, /^block .*(cromo|hidromet)/, 'Griferías'],
  [/^Grifer/, /^revoque/, 'Pastinas, adhesivos e impermeabilizantes'],
  [/^Grifer/, /^moon kit acc|^set 5 piezas|^kit accesorios|^barral/, 'Muebles y accesorios de baño'],
  [/^Construcción/, /accionamiento/, 'Sanitarios'],
  [/^Muebles/, /^asiento/, 'Sanitarios'],
  [/^Sanitarios/, /bimando|bicomando|monocomando|^canilla|^hit |^renoir|^bidet fusion|^bidet peirano c.ceram/, 'Griferías'],
];

/** Las reglas se prueban en orden: gana la primera. `null` = el resto del rubro. */
export const ARBOL = [
  { nombre: 'Pisos y revestimientos', handle: 'pisos-y-revestimientos', tipos: ['Pisos y revestimientos', 'Guardas, perfiles y zócalos', 'Revestimientos'], subs: [
    ['Perfiles, guardas y zócalos', 'perfiles-guardas-y-zocalos', (t, r) => r.startsWith('Guardas') || /listel/.test(t)],
    ['Bordes y piezas para exterior', 'bordes-y-exterior', /atermic|adoquin|\bborde\b|solarium/],
    ['Mallas y mosaicos', 'mallas-y-mosaicos', /malla|^mosaico|venecit|veneciano|tozetto|^sara|^green black/],
    ['Pisos flotantes y vinílicos', 'pisos-flotantes', /flotante|\bspc\b|vinilic|^piso (flot|lam)/],
    ['Cerámicas', 'ceramicas', /^ceramic[ao]/],
    ['Porcelanatos', 'porcelanatos', /porcel|\bporc\b|\bpo\/es|\bpoe\b|porc\/|\bspl\b|dob\/ca|^polo 60/],
    ['Revestimientos de pared', 'revestimientos-de-pared', null],
  ] },
  { nombre: 'Grifería', handle: 'griferia', tipos: ['Griferías', 'Griferia'], subs: [
    ['Kits y repuestos de grifería', 'kits-y-repuestos-de-griferia', /^tapa |^kit griferia/],
    ['Grifería de cocina', 'griferia-de-cocina', /cocina|\bcoc\b|mesada|gourmet/],
    ['Grifería de bidet', 'griferia-de-bidet', /\bbidet?\b/],
    ['Grifería de ducha y bañera', 'griferia-de-ducha', /duch|lluv|banera|barral|transf|embutir|exterior/],
    ['Grifería de lavatorio', 'griferia-de-lavatorio', null],
  ] },
  { nombre: 'Sanitarios', handle: 'sanitarios', tipos: ['Sanitarios', 'Inodoros'], subs: [
    ['Conjuntos de baño', 'conjuntos-de-bano', /^combo|^conj/],
    ['Bañeras, platos y box de ducha', 'baneras-y-duchas', /^banera|plato ducha|^box /],
    ['Depósitos y accionamientos', 'depositos', /^dep(osito)?\b|accionamiento|valvula/],
    ['Asientos y tapas', 'asientos-y-tapas', /^tapa|^asiento/],
    ['Bachas y lavatorios', 'bachas-y-lavatorios', /^bacha|^lav|lavatorio|^columna|^sop|lavabo/],
    ['Bidets', 'bidets', /\bbidet?\b/],
    ['Inodoros', 'inodoros', null],
  ] },
  { nombre: 'Baño', handle: 'bano', tipos: ['Muebles y accesorios de baño'], subs: [
    ['Espejos', 'espejos', /^esp(ejo)?\b/],
    ['Vanitorys y muebles', 'vanitorys-y-muebles', /vanit|^mueble/],
    ['Accesorios de baño', 'accesorios-de-bano', null],
  ] },
  { nombre: 'Cocina', handle: 'cocina', tipos: ['Piletas de cocina', 'Cocina y electrodomésticos'], subs: [
    ['Piletas', 'piletas', (t, r) => r.startsWith('Piletas') && /^pilet|^mesada/.test(t)],
    ['Accesorios para piletas', 'accesorios-para-piletas', (t, r) => r.startsWith('Piletas')],
    ['Anafes, hornos y campanas', 'anafes-hornos-y-campanas', /anafe|horno (elec|para|a )|campana|^cocina|parrilla|fogonero/],
    ['Electrodomésticos', 'electrodomesticos', null],
  ] },
  { nombre: 'Instalaciones', handle: 'instalaciones', tipos: ['Tanques, bombas e instalaciones', 'Termotanques y calefacción', 'Instalaciones'], subs: [
    ['Termotanques', 'termotanques', /termotanque|e-termo/],
    ['Calefacción', 'calefaccion', /calef/],
    ['Tanques y cisternas', 'tanques', /tanque|septica|camara|filtro/],
    ['Bombas de agua', 'bombas', /bomba|equipo|presuriz|control automatico/],
    ['Rejas, válvulas y desagües', 'rejas-valvulas-y-desagues', /reja|valvula|desague|flotante|gotero|^tapa simple/],
    ['Caños y conexiones', 'canos-y-conexiones', null],
  ] },
  { nombre: 'Obra gruesa', handle: 'construccion', tipos: ['Pastinas, adhesivos e impermeabilizantes', 'Construcción en seco'], subs: [
    ['Tornillería', 'tornilleria', /^tornillo|^taco |^tarugo|^bulon|^arandela|^tuerca|^tirafondo/],
    ['Construcción en seco', 'construccion-en-seco', (t, r) => r.startsWith('Construcción')],
    ['Pastinas', 'pastinas', /^pastina/],
    ['Membranas e impermeabilizantes', 'impermeabilizantes', /membrana|hidrofugo|infiltracion|asfaltic|tapagotera|impregnante/],
    ['Pinturas y enduidos', 'pinturas-y-enduidos', /latex|enduido|fijador|masilla|ligante/],
    ['Adhesivos, cementos y aditivos', 'adhesivos-y-cementos', null],
  ] },
];

/** Devuelve [categoría, subcategoría] o null si el rubro no está en el árbol. */
export function clasificar({ title, productType }) {
  const cat = ARBOL.find((c) => c.tipos.includes(productType));
  if (!cat) return null;
  const t = norm(title);
  const sub = cat.subs.find(([, , r]) => r === null || (typeof r === 'function' ? r(t, productType) : r.test(t)));
  return [cat, sub];
}

const aplicar = process.argv.includes('--aplicar');
const productos = [];
for (let c = null; ;) {
  const { products: p } = await admin('query($c: String) { products(first: 100, after: $c) { pageInfo { hasNextPage endCursor } nodes { id title status productType tags mediaCount { count } } } }', { c });
  productos.push(...p.nodes);
  if (!p.pageInfo.hasNextPage) break;
  c = p.pageInfo.endCursor;
}
const corregidos = [];
for (const p of productos) {
  const c = CORRECCIONES.find(([rubro, nombre]) => rubro.test(p.productType) && nombre.test(norm(p.title)));
  if (c) { corregidos.push(`${p.title}: ${p.productType} → ${c[2]}`); p.productType = c[2]; p.corregido = true; }
}
const grupos = new Map();
const sinRubro = [];
for (const p of productos) {
  const r = clasificar(p);
  if (!r) { sinRubro.push(p.title); continue; }
  p.sub = `sub:${r[1][1]}`;
  if (!grupos.has(r[1][1])) grupos.set(r[1][1], []);
  grupos.get(r[1][1]).push(p);
}
for (const c of ARBOL) {
  const de = (h) => grupos.get(h) ?? [];
  console.log(`\n${c.nombre} (${c.subs.reduce((n, s) => n + de(s[1]).length, 0)})`);
  for (const [nombre, h] of c.subs) console.log(`  ${nombre}: ${de(h).length} · con foto ${de(h).filter((p) => p.mediaCount.count).length}`);
}
console.log('\nSin rubro:', sinRubro);
console.log('Rubros a corregir:', corregidos);
const salida = process.argv.find((a) => a.startsWith('--json='));
if (salida) writeFileSync(salida.slice(7), JSON.stringify([...grupos].map(([h, l]) => [h, l.map((p) => [p.title, p.productType, p.mediaCount.count, p.status])])));

if (aplicar) {
  const faltan = productos.filter((p) => p.sub && (p.corregido || !p.tags.includes(p.sub) || p.tags.some((t) => t.startsWith('sub:') && t !== p.sub)));
  console.log('\nEtiquetas a poner:', faltan.length);
  const errores = [];
  for (let i = 0; i < faltan.length; i += 20) {
    const t = faltan.slice(i, i + 20);
    const vars = Object.fromEntries(t.map((p, j) => [`p${j}`, { id: p.id, tags: [...p.tags.filter((x) => !x.startsWith('sub:')), p.sub], ...(p.corregido && { productType: p.productType }) }]));
    const q = `mutation(${t.map((_, j) => `$p${j}: ProductUpdateInput!`).join(', ')}) { ${t.map((_, j) => `r${j}: productUpdate(product: $p${j}) { userErrors { message } }`).join(' ')} }`;
    let d;
    for (let n = 1; ; n++) { try { d = await admin(q, vars); break; } catch (e) { if (n >= 8) throw e; await new Promise((r) => setTimeout(r, 3000 * n)); } }
    Object.values(d).forEach((r) => errores.push(...r.userErrors.map((e) => e.message)));
    await new Promise((r) => setTimeout(r, 1200));
  }
  const { collections } = await admin('{ collections(first: 250) { nodes { handle ruleSet { rules { column } } } } }');
  const hay = new Map(collections.nodes.map((c) => [c.handle, c]));
  const crear = async (title, handle, rules) => {
    // Si el handle lo usa una colección manual vieja, la nueva nace con "-nueva" y se intercambian al publicar.
    const h = hay.has(handle) && !hay.get(handle).ruleSet ? `${handle}-nueva` : handle;
    if (hay.has(h)) return;
    const { collectionCreate: r } = await admin('mutation($i: CollectionInput!) { collectionCreate(input: $i) { collection { handle } userErrors { field message } } }', { i: { title, handle: h, ruleSet: { appliedDisjunctively: true, rules } } });
    errores.push(...r.userErrors.map((e) => `${handle}: ${e.message}`));
    console.log('colección', r.collection?.handle);
  };
  for (const c of ARBOL) {
    await crear(c.nombre, c.handle, c.tipos.map((condition) => ({ column: 'TYPE', relation: 'EQUALS', condition })));
    for (const [nombre, h] of c.subs) if (grupos.get(h)?.length) await crear(nombre, h, [{ column: 'TAG', relation: 'EQUALS', condition: `sub:${h}` }]);
  }
  console.log('Errores:', errores);
}
