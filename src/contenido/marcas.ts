// Logos de las marcas que vende Samaco (public/marcas, 96 px de alto, fondo blanco).
// Son el respaldo: un logo cargado en Shopify (metaobjeto "Marca") con el mismo nombre lo reemplaza.
// `alias`: otros nombres con los que la marca puede venir como proveedor desde PalJet.
import { claveMarca } from './opciones.js';

export interface MarcaLogo { nombre: string; logo: string; alias?: string[] }

export const MARCAS: MarcaLogo[] = [
  { nombre: 'Roca', logo: '/marcas/roca.webp', alias: ['ROCA - CAPEA'] },
  { nombre: 'FV', logo: '/marcas/fv.webp' },
  { nombre: 'Ferrum', logo: '/marcas/ferrum.webp' },
  { nombre: 'Durlock', logo: '/marcas/durlock.webp' },
  { nombre: 'Cerámica San Lorenzo', logo: '/marcas/san-lorenzo.webp', alias: ['San Lorenzo'] },
  { nombre: 'Johnson Acero', logo: '/marcas/johnson-acero.webp', alias: ['Johnson', 'JOHNSON ACERO S.A.'] },
  { nombre: 'Villagres', logo: '/marcas/villagres.webp' },
  { nombre: 'Moldumet', logo: '/marcas/moldumet.webp' },
  { nombre: 'Megaflex', logo: '/marcas/megaflex.webp' },
  { nombre: 'Cefas', logo: '/marcas/cefas.webp' },
  { nombre: 'Cerámica Scop', logo: '/marcas/scop.webp', alias: ['Scop'] },
  { nombre: 'Marazzi', logo: '/marcas/marazzi.webp' },
  { nombre: 'Lourdes', logo: '/marcas/lourdes.webp', alias: ['Cerámicas Lourdes', 'CER. LOURDES'] },
  { nombre: 'Rheem', logo: '/marcas/rheem.webp' },
  { nombre: 'Gerdau', logo: '/marcas/gerdau.webp' },
  { nombre: 'Eskabe', logo: '/marcas/eskabe.webp' },
  { nombre: 'Elizabeth', logo: '/marcas/elizabeth.webp', alias: ['Cerámica Elizabeth'] },
  { nombre: 'Dune', logo: '/marcas/dune.webp' },
  { nombre: 'Cerro Negro', logo: '/marcas/cerro-negro.webp', alias: ['Cerámicas Cerro Negro', 'CANTERAS CERRO NEGRO'] },
  { nombre: 'Cerámica Alberdi', logo: '/marcas/alberdi.webp', alias: ['Alberdi'] },
  { nombre: 'Piú', logo: '/marcas/piu.webp' },
  { nombre: 'Atrim', logo: '/marcas/atrim.webp' },
  { nombre: 'Acuarela', logo: '/marcas/acuarela.webp', alias: ['Acuarela Cerámicas'] },
  { nombre: 'Ariston', logo: '/marcas/ariston.webp' },
  { nombre: 'Peirano', logo: '/marcas/peirano.webp', alias: ['Grifería Peirano'] },
  { nombre: 'Nobili', logo: '/marcas/nobili.webp' },
  { nombre: 'IPS', logo: '/marcas/ips.webp', alias: ['I.P.S.', 'IPS Fusión'] },
];

/** { "roca": "/marcas/roca.webp", "san lorenzo": … } con nombre y alias normalizados. */
export const LOGOS_MARCAS: Record<string, string> = Object.fromEntries(
  MARCAS.flatMap(m => [m.nombre, ...(m.alias ?? [])].map(n => [claveMarca(n), m.logo])),
);
