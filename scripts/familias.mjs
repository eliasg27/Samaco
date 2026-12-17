// Agrupa productos iguales que solo cambian de color o medida: carga samaco.familia / color / medida en Shopify.
// El sitio los muestra como una sola tarjeta con selector (src/lib/familia.ts). No toca nombre, precio, stock ni código.
//
//   node scripts/familias.mjs            → solo lista los grupos (docs/familias-productos.md). No escribe en Shopify.
//   node scripts/familias.mjs --aplicar  → crea los campos y los completa. Se puede repetir cuando entren productos nuevos.
//
// No pisa lo cargado a mano en Shopify: si un producto ya tiene familia, se saltea.
import { writeFileSync } from 'node:fs';
import { admin } from './shopify-admin.mjs';

const N = String.raw`(\d+(?:[.,]\d+)?)`;
const kg = (m) => `${m} kg`;
const litros = (m) => `${m} L`;
const cm = (m) => `${m.replace(/X/g, ' x ')} cm`;

// Tildes y ñ que PalJet no manda.
const COLORES = { ESTANO: 'Estaño', OPALO: 'Ópalo', NACAR: 'Nácar', VISON: 'Visón' };
const color = (t) => COLORES[t] ?? t.charAt(0) + t.slice(1).toLowerCase();

// [familia, patrón del nombre de PalJet, qué captura cada paréntesis]
const REGLAS = [
  ['Pastina Klaukol Impermeable', `^PASTINA KLAUKOL IMPERMEABLE (.+?) X ?${N} ?KG$`, (c, m) => ({ color: color(c), medida: kg(m) })],
  ['Pastina Klaukol Porcelanato', `^PASTINA KLAUKOL PORCELANATO (.+?) X ?${N} ?KG$`, (c, m) => ({ color: color(c), medida: kg(m) })],
  ['Hidrófugo Sinteplast', `^HIDROFUGO SINTEPLAST ${N} KG$`, (m) => ({ medida: kg(m) })],
  ['Potenciador Sinteplast Látex', `^POTENCIADOR SINTEPLAST LATEX X ${N} LTS$`, (m) => ({ medida: litros(m) })],
  ['Ligante Vinílico Sinteplast', `^LIGANTE VINILICO SINTEPLAST X ${N} LTS?$`, (m) => ({ medida: litros(m) })],
  ['Infiltración Sinteplast', `^INFILTRACION SINTEPLAST X ${N} LT$`, (m) => ({ medida: litros(m) })],
  ['Membrana Sinteplast de Curado Base Acuosa', `^MEMBRANA SINTEPLAST DE CURADO BASE ACUOSA X ${N} LTS$`, (m) => ({ medida: litros(m) })],
  ['Pintura Asfáltica Koverpaint', `^PINTURA ASFALTICA KOVERPAINT X ${N} LITROS$`, (m) => ({ medida: litros(m) })],
  ['Tanque Tinacos Tricapa c/Flot.', `^TANQUE TINACOS TRICAPA ${N} LTS. C/FLOT.$`, (m) => ({ medida: litros(m) })],
  ['Tanque Rotoplas Multicapa c/Flotante', `^TANQUE ROTOPLAS MULTICAPA ${N} ?L(?:ITROS)? C/FLOTANTE$`, (m) => ({ medida: litros(m) })],
  ['Tanque Rotoplas Multicapa Flat', `^TANQUE ROTOPLAS MULTICAPA FLAT ${N} LITROS$`, (m) => ({ medida: litros(m) })],
  ['Termotanque Rheem G/N de Pie', `^TERMOTANQUE RHEEM ${N} LTS. G/N DE PIE$`, (m) => ({ medida: litros(m) })],
  ['Termotanque Rheem Eléctrico de Pie', `^TERMOTANQUE RHEEM ${N} LITROS ELECTRICO DE PIE$`, (m) => ({ medida: litros(m) })],
  ['Termotanque Sherman Multi Gas de Pie', `^TERMOTANQUE SHERMAN ${N} LTS. MULTI GAS DE PIE$`, (m) => ({ medida: litros(m) })],
  ['Bañera Atuel Blanco', '^BANERA (?:FERRUM )?ATUEL (\\d+X\\d+X\\d+) BLANCO$', (m) => ({ medida: cm(m) })],
  ['Bañera Serena Ferrum', '^BANERA SERENA FERRUM (\\d+X\\d+)$', (m) => ({ medida: cm(m) })],
  // Liviana y pesada son productos distintos. Lo que va después de " · " no tiene que estar en el nombre (src/lib/familia.ts).
  ['Reja Casal con Marco para Piso · Liviana', '^REJA CASAL CON MARCO PARA PISO (\\d+)(?: ?X ?\\d+)? LIV\\.(CRO|PUL)$',
    (n, a) => ({ medida: `${n} x ${n} cm${a === 'PUL' ? ' pulida' : ''}` })],
  ['Reja Casal con Marco para Piso · Pesada', '^REJA CASAL CON MARCO PARA PISO (\\d+)(?: ?X ?\\d+)? PES\\.(CRO|PUL)$',
    (n, a) => ({ medida: `${n} x ${n} cm${a === 'PUL' ? ' pulida' : ''}` })],
  ['Reja Casal para Piso Acero Giratoria', '^REJA CASAL PARA PISO (\\d+X\\d+) ACERO GIRATORIA$', (m) => ({ medida: cm(m) })],
  ['Reja con Marco para Piso Inox', '^REJA CON MARCO PARA PISO (\\d+)(?:X\\d+)? INOX$', (n) => ({ medida: `${n} x ${n} cm` })],
].map(([familia, patron, datos]) => ({ familia, re: new RegExp(patron), datos }));

const CAMPOS = [['familia', 'Familia (agrupa colores y medidas)'], ['color', 'Color'], ['medida', 'Medida']];
const aplicar = process.argv.includes('--aplicar');

const productos = [];
for (let cursor = null; ;) {
  const { products } = await admin(
    `query($c: String) { products(first: 250, after: $c) { pageInfo { hasNextPage endCursor }
      nodes { id title status familia: metafield(namespace: "samaco", key: "familia") { value } variants(first: 1) { nodes { sku price } } } } }`, { c: cursor });
  productos.push(...products.nodes);
  if (!products.pageInfo.hasNextPage) break;
  cursor = products.pageInfo.endCursor;
}

const sinTildes = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const tokens = (s) => sinTildes(s).split(/[^A-Z0-9]+/).filter((p) => p.length >= 3);

const grupos = new Map();
for (const p of productos) {
  const titulo = sinTildes(p.title).replace(/\s+/g, ' ').trim();
  for (const { familia, re, datos } of REGLAS) {
    const m = re.exec(titulo);
    if (!m) continue;
    // El sitio busca a la familia por las palabras de su nombre: tienen que estar en el de cada producto.
    const faltan = tokens(familia.split('·')[0]).filter((t) => !tokens(p.title).includes(t));
    if (faltan.length) throw new Error(`"${familia}": ${faltan.join(', ')} no está en "${p.title}"`);
    grupos.set(familia, [...(grupos.get(familia) ?? []), { ...p, ...datos(...m.slice(1)) }]);
    break;
  }
}

const num = (s) => Number((/\d+(?:[.,]\d+)?/.exec(s ?? '') ?? ['0'])[0].replace(',', '.'));
const pesos = (v) => '$' + Math.round(Number(v)).toLocaleString('es-AR');
const md = ['# Familias de productos', '',
  'Productos que en el sitio se muestran como uno solo, con selector de color y medida. En Shopify y PalJet siguen separados.',
  'Lo genera `node scripts/familias.mjs`.', ''];
let total = 0;
for (const [familia, lista] of grupos) {
  const repetidos = lista.filter((a, i) => lista.findIndex((b) => b.color === a.color && b.medida === a.medida) !== i);
  if (repetidos.length) throw new Error(`"${familia}" tiene dos productos con la misma opción: ${repetidos.map((r) => r.title).join(', ')}`);
  lista.sort((a, b) => (a.color ?? '').localeCompare(b.color ?? '', 'es') || num(a.medida) - num(b.medida));
  total += lista.length;
  console.log(`${String(lista.length).padStart(3)}  ${familia}`);
  const conColor = lista.some((p) => p.color);
  md.push(`## ${familia} (${lista.length})`, '', `| ${conColor ? 'Color | ' : ''}Medida | Precio | Código | Nombre en PalJet |`, `|${conColor ? '---|' : ''}---|---|---|---|`,
    ...lista.map((p) => `| ${conColor ? `${p.color} | ` : ''}${p.medida} | ${pesos(p.variants.nodes[0].price)} | ${p.variants.nodes[0].sku} | ${p.title} |`), '');
}
console.log(`${total} productos → ${grupos.size} fichas`);
writeFileSync(new URL('../docs/familias-productos.md', import.meta.url), md.join('\n'));

if (!aplicar) {
  console.log('Lista en docs/familias-productos.md. No se escribió nada en Shopify (usar --aplicar).');
} else {
  const { metafieldDefinitions } = await admin('{ metafieldDefinitions(first: 50, ownerType: PRODUCT, namespace: "samaco") { nodes { key } } }');
  const estan = new Set(metafieldDefinitions.nodes.map((n) => n.key));
  for (const [key, name] of CAMPOS.filter(([k]) => !estan.has(k))) {
    const { metafieldDefinitionCreate: r } = await admin(
      'mutation($d: MetafieldDefinitionInput!) { metafieldDefinitionCreate(definition: $d) { userErrors { message } } }',
      { d: { namespace: 'samaco', key, name, type: 'single_line_text_field', ownerType: 'PRODUCT', pin: true, access: { storefront: 'PUBLIC_READ' } } });
    if (r.userErrors.length) throw new Error(`samaco.${key}: ${r.userErrors.map((e) => e.message).join('; ')}`);
    console.log(`+ samaco.${key}`);
  }
  const campos = [...grupos].flatMap(([familia, lista]) => lista.filter((p) => !p.familia?.value).flatMap((p) =>
    // La familia va última: si algo se corta, al repetir se completa.
    Object.entries({ color: p.color, medida: p.medida, familia }).filter(([, v]) => v)
      .map(([key, value]) => ({ ownerId: p.id, namespace: 'samaco', key, type: 'single_line_text_field', value }))));
  // Shopify acepta hasta 25 por llamada.
  for (let i = 0; i < campos.length; i += 25) {
    const { metafieldsSet: r } = await admin('mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }', { m: campos.slice(i, i + 25) });
    if (r.userErrors.length) throw new Error(r.userErrors.map((e) => e.message).join('; '));
  }
  console.log(`${campos.length} campos cargados.`);
}
