// Carga la base actual del Círculo de Profesionales como clientes de Shopify, así cada miembro entra con su email
// (código, sin contraseña) y ya encuentra su panel. No manda ningún mail.
//
//   node scripts/cps-importar.mjs "C:/ruta/base.csv"                                 solo muestra qué haría
//   node scripts/cps-importar.mjs "C:/ruta/base.csv" --aplicar --estado=aprobado     crea las cuentas
//
// --estado: aprobado (miembro activo) o pendiente (Samaco lo revisa después).
// Se puede volver a correr: a quien ya está en el Círculo (tag `cps`) no lo toca.
// El CSV tiene datos personales: guardarlo fuera del repo.
import { readFileSync } from 'node:fs';
import { admin } from './shopify-admin.mjs';
import { COLEGIOS, COMO_NOS_CONOCISTE, COMPRAS_EN_SAMACO, PROFESIONES, SEDES, ZONAS } from '../src/profesionales/types.ts';

const args = process.argv.slice(2);
const archivo = args.find((a) => !a.startsWith('--'));
const aplicar = args.includes('--aplicar');
const estado = args.find((a) => a.startsWith('--estado='))?.split('=')[1];
if (!archivo) throw new Error('Falta la ruta del CSV.');
if (aplicar && !['aprobado', 'pendiente'].includes(estado)) throw new Error('Con --aplicar hay que elegir --estado=aprobado o --estado=pendiente.');

// ── Lectura del CSV ───────────────────────────────────────────────────────────
function leerCsv(texto) {
  const t = texto.replace(/^\uFEFF/, '');
  const linea1 = t.slice(0, t.search(/\r?\n|$/));
  const sep = [',', ';', '\t'].sort((a, b) => linea1.split(b).length - linea1.split(a).length)[0];
  const filas = [];
  let fila = [], campo = '', comillas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (comillas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === sep) { fila.push(campo); campo = ''; }
    else if (c === '\n') { fila.push(campo); filas.push(fila); fila = []; campo = ''; }
    else if (c !== '\r') campo += c;
  }
  if (campo || fila.length) { fila.push(campo); filas.push(fila); }
  return filas.map((f) => f.map((v) => v.trim())).filter((f) => f.some(Boolean));
}

const normal = (s = '') => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

// Encabezados del formulario de Google y variantes comunes. El primero que coincide gana.
const COLUMNAS = {
  email: /mail|correo/,
  telefono: /whatsapp|telefono|celular/,
  nombreCompleto: /nombre y apellido|nombre completo|apellido y nombre/,
  nombre: /^nombres?$/,
  apellido: /^apellidos?$/,
  profesion: /especialidad|profesion/,
  zona: /zona/,
  sede: /^sede/,
  compras: /compras? en samaco/,
  conocio: /como te enteraste|como nos conoc/,
  matricula: /matricula/,
  colegio: /colegio|consejo/,
  estudio: /estudio|empresa/,
};

const [encabezado, ...filas] = leerCsv(readFileSync(archivo, 'utf8'));
const indice = Object.fromEntries(Object.entries(COLUMNAS).map(([k, re]) => [k, encabezado.findIndex((h) => re.test(normal(h)))]));
console.log('Columnas reconocidas:');
for (const [k, i] of Object.entries(indice)) console.log(`  ${k.padEnd(15)} ${i < 0 ? '—' : `"${encabezado[i]}"`}`);
if (indice.email < 0) throw new Error('No encontré la columna del email.');
if (indice.nombreCompleto < 0 && indice.nombre < 0) throw new Error('No encontré la columna del nombre.');

/** Texto tal como lo espera el sitio (api/_lib/cps.ts), o undefined si no coincide con ninguna opción. */
const opcion = (mapa, v) => v && Object.values(mapa).find((o) => normal(o) === normal(v));

const avisos = [];
const vistos = new Set();
const personas = [];
filas.forEach((f, n) => {
  const v = (k) => (indice[k] < 0 ? '' : f[indice[k]] ?? '');
  const renglon = n + 2;
  const email = v('email').toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return avisos.push(`Fila ${renglon}: email vacío o inválido, se saltea.`);
  if (vistos.has(email)) return avisos.push(`Fila ${renglon}: email repetido, se usa la primera fila.`);
  let nombre = v('nombre'), apellido = v('apellido');
  if (!nombre) {
    const alReves = /apellido y nombre/.test(normal(encabezado[indice.nombreCompleto]));
    const completo = v('nombreCompleto');
    if (completo.includes(',')) [apellido, nombre] = completo.split(',').map((s) => s.trim());
    else {
      const [primera = '', ...resto] = completo.split(/\s+/);
      [nombre, apellido] = alReves ? [resto.join(' '), primera] : [primera, resto.join(' ')];
    }
  }
  if (!nombre) return avisos.push(`Fila ${renglon}: sin nombre, se saltea.`);
  vistos.add(email);
  const profesion = opcion(PROFESIONES, v('profesion')) ?? PROFESIONES.otro;
  if (v('profesion') && !['otro', normal(profesion)].includes(normal(v('profesion')))) avisos.push(`Fila ${renglon}: especialidad "${v('profesion')}" queda como "${profesion}".`);
  const zona = opcion(ZONAS, v('zona')) ?? ZONAS.otros;
  if (v('zona') && normal(zona) !== normal(v('zona'))) avisos.push(`Fila ${renglon}: zona "${v('zona')}" queda como "${zona}".`);
  const sede = /san juan/.test(normal(`${v('sede')} ${v('zona')}`)) ? SEDES['san-juan'] : SEDES.mendoza;
  const campos = {
    profesion, zona, sede,
    whatsapp: v('telefono'), matricula: v('matricula'), estudio: v('estudio'),
    colegio: v('matricula') ? opcion(COLEGIOS, v('colegio')) : undefined,
    compras_en_samaco: opcion(COMPRAS_EN_SAMACO, v('compras')),
    como_nos_conociste: opcion(COMO_NOS_CONOCISTE, v('conocio')),
  };
  personas.push({ email, nombre, apellido, campos });
});

// ── Comparación con Shopify ───────────────────────────────────────────────────
const clientes = new Map();
for (let cursor = null, sigue = true; sigue;) {
  const { customers } = await admin(
    `query($c: String) { customers(first: 250, after: $c) { pageInfo { hasNextPage endCursor } nodes { id email firstName lastName tags } } }`, { c: cursor });
  for (const c of customers.nodes) if (c.email) clientes.set(c.email.toLowerCase(), c);
  ({ hasNextPage: sigue, endCursor: cursor } = customers.pageInfo);
}
const yaEstan = personas.filter((p) => clientes.get(p.email)?.tags.includes('cps'));
const aSumar = personas.filter((p) => clientes.has(p.email) && !clientes.get(p.email).tags.includes('cps'));
const aCrear = personas.filter((p) => !clientes.has(p.email));

if (avisos.length) console.log(`\nPara revisar (${avisos.length}):\n  ${avisos.join('\n  ')}`);
console.log(`\nFilas: ${filas.length} · válidas: ${personas.length}`);
console.log(`  Cuentas nuevas: ${aCrear.length}`);
console.log(`  Ya son clientes, se suman al Círculo: ${aSumar.length}`);
console.log(`  Ya tienen solicitud en el Círculo, no se tocan: ${yaEstan.length}`);
if (!aplicar) { console.log('\nNo se cambió nada. Para cargarlos: --aplicar --estado=aprobado'); process.exit(0); }

// ── Carga ─────────────────────────────────────────────────────────────────────
const tags = ['cps', `cps-${estado}`];
const metafields = (p) => [
  ...Object.entries(p.campos).filter(([, v]) => v).map(([key, v]) => ({ namespace: 'cps', key, type: 'single_line_text_field', value: v.slice(0, 200) })),
  // Aparecer en el directorio es decisión de cada uno: lo activa desde su perfil.
  { namespace: 'cps', key: 'directorio', type: 'boolean', value: 'false' },
  { namespace: 'cps', key: 'fecha_alta', type: 'date_time', value: new Date().toISOString() },
];
const controlar = (r) => { if (r.userErrors.length) throw new Error(r.userErrors.map((e) => e.message).join('; ')); };

let ok = 0, fallas = 0;
for (const p of [...aCrear, ...aSumar]) {
  try {
    const c = clientes.get(p.email);
    if (c) {
      controlar((await admin(`mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
        { m: metafields(p).map((m) => ({ ...m, ownerId: c.id })) })).metafieldsSet);
      const faltan = { ...(!c.firstName?.trim() && { firstName: p.nombre }), ...(!c.lastName?.trim() && p.apellido && { lastName: p.apellido }) };
      if (Object.keys(faltan).length) {
        controlar((await admin(`mutation($i: CustomerInput!) { customerUpdate(input: $i) { userErrors { message } } }`, { i: { id: c.id, ...faltan } })).customerUpdate);
      }
      // Los tags van al final: si algo falla antes, al volver a correrlo se reintenta.
      controlar((await admin(`mutation($id: ID!, $t: [String!]!) { tagsAdd(id: $id, tags: $t) { userErrors { message } } }`, { id: c.id, t: tags })).tagsAdd);
    } else {
      controlar((await admin(`mutation($i: CustomerInput!) { customerCreate(input: $i) { userErrors { message } } }`,
        { i: { email: p.email, firstName: p.nombre, lastName: p.apellido, tags, note: 'Importado de la base del Círculo de Profesionales.', metafields: metafields(p) } })).customerCreate);
    }
    ok++;
  } catch (e) {
    fallas++;
    console.log(`! ${p.email}: ${e.message}`);
  }
  await new Promise((r) => setTimeout(r, 250)); // por debajo del límite de la Admin API
}
console.log(`\nCargados: ${ok} · con error: ${fallas}`);
if (fallas) process.exitCode = 1;
