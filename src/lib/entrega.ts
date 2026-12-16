// Entrega del checkout propio: retiro en sucursal o envío a domicilio. Lo comparten /pagar y la API.
// El envío es propio de Samaco y se cobra por km: la tarifa está acá (costoEnvio), no en Shopify.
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

/** Km por ruta desde la sucursal que despacha más cerca; undefined si la localidad no está en la lista. */
export const kmDeEntrega = (d: Pick<Direccion, 'departamento' | 'localidad'>): number | undefined =>
  departamentoPorNombre(d.departamento)?.localidades[d.localidad];

export const entregaEnZona = (d: Direccion) => d.provincia === PROVINCIA_ENTREGA && codigoPostalDeMendoza(d.codigoPostal);

export const PRECIO_POR_KM = 2000;
/** Desde este monto de productos (a precio de lista) los primeros KM_SIN_CARGO van gratis y se cobran los que pasen. */
export const ENVIO_SIN_CARGO_DESDE = 900_000;
export const KM_SIN_CARGO = 25;

/** Costo de envío según los km hasta la localidad y el monto de los productos a precio de lista, sin descuentos. */
export const costoEnvio = (km: number, montoLista: number) =>
  Math.max(0, km - (montoLista >= ENVIO_SIN_CARGO_DESDE ? KM_SIN_CARGO : 0)) * PRECIO_POR_KM;

/** El envío para esa dirección, o undefined si todavía falta la localidad. */
export function envioPara(d: Pick<Direccion, 'departamento' | 'localidad'>, montoLista: number): OpcionEnvio | undefined {
  const km = kmDeEntrega(d);
  return km === undefined ? undefined : { codigo: 'ENVIO-KM', titulo: `Envío a domicilio (${km} km)`, costo: costoEnvio(km, montoLista) };
}

/** Mensaje de error, o null si la dirección está completa. */
export function errorDireccion(d: Direccion): string | null {
  if (d.calle.trim().length < 2) return 'Ingresá la calle de entrega.';
  if (!/\d|^s\/?n$/i.test(d.numero.trim())) return 'Ingresá el número de la calle (o "s/n" si no tiene).';
  if (!departamentoPorNombre(d.departamento)) return 'Elegí el departamento de entrega.';
  if (kmDeEntrega(d) === undefined) return 'Elegí la localidad de entrega.';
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
