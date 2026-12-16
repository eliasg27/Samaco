// Genera src/lib/mendoza.ts: departamentos y localidades de Mendoza con los km por ruta desde la sucursal que despacha
// más cerca. Datos: georef (datos.gob.ar) y OSRM (OpenStreetMap). Correrlo de nuevo si cambia una sucursal de despacho.
//   node scripts/mendoza-localidades.mjs
import { writeFileSync } from 'node:fs';

// Casa Central y Luján de Cuyo (ubicación de sus links de Google Maps en src/lib/sucursales.ts).
const DESPACHO = [[-68.8355627, -32.877698], [-68.8506541, -32.9893949]];
// Código postal de la cabecera: se precarga y el cliente lo puede corregir.
const CP = { 'Capital': 5500, 'Godoy Cruz': 5501, 'Guaymallén': 5519, 'Las Heras': 5539, 'Luján de Cuyo': 5507, 'Maipú': 5515, 'Lavalle': 5533,
  'San Martín': 5570, 'Junín': 5573, 'Rivadavia': 5577, 'Santa Rosa': 5596, 'La Paz': 5590, 'Tupungato': 5561, 'Tunuyán': 5560, 'San Carlos': 5569,
  'San Rafael': 5600, 'General Alvear': 5620, 'Malargüe': 5613 };
const ORDEN = Object.keys(CP);
// Parajes que no figuran como localidad pero la gente usa.
const SUMAR = ['Russell', 'Anchoris', 'Villa Seca', 'Los Árboles', 'Gualtallary', 'El Algarrobo', 'Los Molles', 'Cañada Seca', 'La Carrera', 'Alto Salvador', 'Buen Orden', 'Vallecitos', 'Villa El Chacón', 'El Algarrobal'];
// Barrios, secciones y nombres repetidos ("Ciudad de Maipú" y "Maipú"): para eso está "Otra localidad".
const SACAR = /^(Barrio|Ciudad|\d+\w* Sección|Presidente Sarmiento|Las Tortugas|San Francisco del Monte|Sierras de Encalada|Pobre Diablo)\b/;

const georef = async (que) => (await (await fetch(`https://apis.datos.gob.ar/georef/api/${que}?provincia=50&max=1000&campos=nombre,departamento.nombre,centroide`)).json())[que];
const todas = [...await georef('localidades'), ...(await georef('asentamientos')).filter((a) => SUMAR.includes(a.nombre))]
  .filter((l) => l.departamento?.nombre && !SACAR.test(l.nombre));
const unicas = [...new Map(todas.map((l) => [`${l.departamento.nombre}|${l.nombre}`, l])).values()];

const km = [];
for (let i = 0; i < unicas.length; i += 80) {
  const tanda = unicas.slice(i, i + 80);
  const puntos = [...DESPACHO, ...tanda.map((l) => [l.centroide.lon, l.centroide.lat])].map((p) => p.join(',')).join(';');
  const r = await (await fetch(`https://router.project-osrm.org/table/v1/driving/${puntos}?sources=0;1&annotations=distance`)).json();
  if (r.code !== 'Ok') throw new Error(`OSRM: ${r.code} ${r.message ?? ''}`);
  tanda.forEach((_, j) => km.push(Math.round(Math.min(r.distances[0][j + 2] ?? Infinity, r.distances[1][j + 2] ?? Infinity) / 1000)));
}
const lineas = ORDEN.map((d) => {
  const ls = unicas.map((l, i) => ({ nombre: d === 'Capital' ? 'Ciudad de Mendoza' : l.nombre, depto: l.departamento.nombre, km: km[i] })).filter((l) => l.depto === d)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  if (!ls.length || ls.some((l) => !Number.isFinite(l.km))) throw new Error(`Faltan datos de ${d}`);
  return `  { nombre: '${d}', cp: '${CP[d]}', localidades: { ${ls.map((l) => `'${l.nombre}': ${l.km}`).join(', ')} } },`;
});
writeFileSync('src/lib/mendoza.ts', `// Generado por scripts/mendoza-localidades.mjs: no editar a mano.
// Departamentos de Mendoza, con el código postal de la cabecera y los km por ruta (aproximados) de cada localidad hasta la
// sucursal que despacha más cerca (Casa Central o Luján de Cuyo).
export interface Departamento { nombre: string; cp: string; localidades: Record<string, number> }

export const DEPARTAMENTOS: Departamento[] = [
${lineas.join('\n')}
];
`);
