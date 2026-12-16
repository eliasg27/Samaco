// Entrega del checkout propio: retiro en sucursal o envío a domicilio. Lo comparten /pagar y la API.
// Los costos de envío NO están acá: salen de Shopify (Configuración → Envío y entrega), ver api/_lib/envio.ts.
import { codigoPostalValido, PROVINCIAS } from './facturacion.js';
import { DEPARTAMENTOS } from './mendoza.js';

export interface Direccion {
  calle: string;
  /** "900" o "s/n". */
  numero: string;
  /** Piso, depto, referencias. Opcional. */
  detalle: string;
  /** Uno de los 18 de Mendoza (lib/mendoza.ts). */
  departamento: string;
  localidad: string;
  provincia: string;
  codigoPostal: string;
}

export const DIRECCION_VACIA: Direccion = { calle: '', numero: '', detalle: '', departamento: '', localidad: '', provincia: 'Mendoza', codigoPostal: '' };

/** Código de provincia que usa Shopify. */
export const CODIGO_PROVINCIA: Record<(typeof PROVINCIAS)[number], string> = {
  'Mendoza': 'M', 'San Juan': 'J', 'San Luis': 'D', 'Buenos Aires': 'B', 'CABA': 'C', 'Catamarca': 'K', 'Chaco': 'H',
  'Chubut': 'U', 'Córdoba': 'X', 'Corrientes': 'W', 'Entre Ríos': 'E', 'Formosa': 'P', 'Jujuy': 'Y', 'La Pampa': 'L',
  'La Rioja': 'F', 'Misiones': 'N', 'Neuquén': 'Q', 'Río Negro': 'R', 'Salta': 'A', 'Santa Cruz': 'Z', 'Santa Fe': 'S',
  'Santiago del Estero': 'G', 'Tierra del Fuego': 'V', 'Tucumán': 'T',
};
export const codigoProvincia = (p: string): string | undefined => CODIGO_PROVINCIA[p as keyof typeof CODIGO_PROVINCIA];

/** Samaco entrega solo en esta provincia. Para retirar en sucursal o facturar vale cualquiera. */
export const PROVINCIA_ENTREGA = 'Mendoza';

/** Los códigos postales de Mendoza van de 5500 a 5699 (o M5500ABC). */
export const codigoPostalDeMendoza = (v: string) => /^(5[56]\d{2}|M5[56]\d{2}[A-Z]{3})$/i.test(v.trim());

export const FUERA_DE_ZONA = 'Solo hacemos envíos en la provincia de Mendoza. Podés comprar y retirar en sucursal.';

export const departamentoPorNombre = (nombre: string) => DEPARTAMENTOS.find((d) => d.nombre === nombre);

/** Km por ruta desde la sucursal que despacha más cerca; undefined si la localidad se escribió a mano. */
export const kmDeEntrega = (d: Pick<Direccion, 'departamento' | 'localidad'>): number | undefined =>
  departamentoPorNombre(d.departamento)?.localidades[d.localidad];

export const entregaEnZona = (d: Direccion) => d.provincia === PROVINCIA_ENTREGA && codigoPostalDeMendoza(d.codigoPostal);

/** Alcanza para cotizar (la calle y el número pueden faltar). */
export const cotizable = (d: Direccion) =>
  !!departamentoPorNombre(d.departamento) && d.localidad.trim().length >= 2 && entregaEnZona(d);

/** Mensaje de error, o null si la dirección está completa. */
export function errorDireccion(d: Direccion): string | null {
  if (d.calle.trim().length < 2) return 'Ingresá la calle de entrega.';
  if (!/\d|^s\/?n$/i.test(d.numero.trim())) return 'Ingresá el número de la calle (o "s/n" si no tiene).';
  if (!departamentoPorNombre(d.departamento)) return 'Elegí el departamento de entrega.';
  if (d.localidad.trim().length < 2) return 'Ingresá la localidad de entrega.';
  if (!codigoPostalValido(d.codigoPostal)) return 'Código postal de entrega inválido (ej: 5500).';
  if (!entregaEnZona(d)) return FUERA_DE_ZONA;
  return null;
}

// Los pagos empezados antes de separar calle y número traen la dirección sin `numero` ni `departamento`.
export const calleYNumero = (d: Direccion) => [d.calle, d.numero].map((x) => (x ?? '').trim()).filter(Boolean).join(' ');
/** "Chacras de Coria, Luján de Cuyo"; una sola vez si se llaman igual. */
export const localidadCompleta = (d: Direccion) =>
  [...new Set([d.localidad, d.departamento].map((x) => (x ?? '').trim()).filter(Boolean))].join(', ');

export const direccionEnTexto = (d: Direccion) =>
  [calleYNumero(d), d.detalle.trim(), localidadCompleta(d), d.provincia, `CP ${d.codigoPostal.trim()}`].filter(Boolean).join(', ');

export interface OpcionEnvio { codigo: string; titulo: string; costo: number }

export type MedioCheckout = 'transferencia' | 'efectivo' | 'tarjeta';
