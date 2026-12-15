// Entrega del checkout propio: retiro en sucursal o envío a domicilio. Lo comparten /pagar y la API.
// Los costos de envío NO están acá: salen de Shopify (Configuración → Envío y entrega), ver api/_lib/envio.ts.
import { codigoPostalValido, PROVINCIAS } from './facturacion.js';

export interface Direccion {
  calle: string;
  /** Piso, depto, referencias. Opcional. */
  detalle: string;
  localidad: string;
  provincia: string;
  codigoPostal: string;
}

export const DIRECCION_VACIA: Direccion = { calle: '', detalle: '', localidad: '', provincia: 'Mendoza', codigoPostal: '' };

/** Código de provincia que usa Shopify. */
export const CODIGO_PROVINCIA: Record<(typeof PROVINCIAS)[number], string> = {
  'Mendoza': 'M', 'San Juan': 'J', 'San Luis': 'D', 'Buenos Aires': 'B', 'CABA': 'C', 'Catamarca': 'K', 'Chaco': 'H',
  'Chubut': 'U', 'Córdoba': 'X', 'Corrientes': 'W', 'Entre Ríos': 'E', 'Formosa': 'P', 'Jujuy': 'Y', 'La Pampa': 'L',
  'La Rioja': 'F', 'Misiones': 'N', 'Neuquén': 'Q', 'Río Negro': 'R', 'Salta': 'A', 'Santa Cruz': 'Z', 'Santa Fe': 'S',
  'Santiago del Estero': 'G', 'Tierra del Fuego': 'V', 'Tucumán': 'T',
};
export const codigoProvincia = (p: string): string | undefined => CODIGO_PROVINCIA[p as keyof typeof CODIGO_PROVINCIA];

/** Alcanza para cotizar (la calle puede faltar). */
export const cotizable = (d: Direccion) =>
  d.localidad.trim().length >= 2 && codigoPostalValido(d.codigoPostal) && !!codigoProvincia(d.provincia);

/** Mensaje de error, o null si la dirección está completa. */
export function errorDireccion(d: Direccion): string | null {
  if (d.calle.trim().length < 4) return 'Ingresá la calle y el número de entrega.';
  if (d.localidad.trim().length < 2) return 'Ingresá la localidad de entrega.';
  if (!codigoPostalValido(d.codigoPostal)) return 'Código postal de entrega inválido (ej: 5500).';
  if (!codigoProvincia(d.provincia)) return 'Elegí la provincia de entrega.';
  return null;
}

export const direccionEnTexto = (d: Direccion) =>
  [d.calle, d.detalle, d.localidad, d.provincia, `CP ${d.codigoPostal}`].map((x) => x.trim()).filter(Boolean).join(', ');

export interface OpcionEnvio { codigo: string; titulo: string; costo: number }

export type MedioCheckout = 'transferencia' | 'efectivo' | 'tarjeta';
