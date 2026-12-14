// Datos de facturación que se piden en el carrito, antes de ir al checkout de Shopify (que no se modifica).
// Solo lo que el checkout NO pide: DNI (consumidor final) o CUIT + razón social + domicilio fiscal (Factura A).
// Mail, teléfono y dirección de envío los pide el checkout de Shopify.
// Viajan al pedido como atributos del carrito (cartCreate attributes) y se ven en el admin en "Detalles adicionales";
// el connector de PalJet los lee para facturar. Nombres de los atributos: ver `aAtributos`.

export type TipoFactura = 'consumidor' | 'a';

export const PROVINCIAS = [
  'Mendoza', 'San Juan', 'San Luis', 'Buenos Aires', 'CABA', 'Catamarca', 'Chaco', 'Chubut', 'Córdoba', 'Corrientes',
  'Entre Ríos', 'Formosa', 'Jujuy', 'La Pampa', 'La Rioja', 'Misiones', 'Neuquén', 'Río Negro', 'Salta',
  'Santa Cruz', 'Santa Fe', 'Santiago del Estero', 'Tierra del Fuego', 'Tucumán',
] as const;

export interface DatosFacturacion {
  tipo: TipoFactura;
  dni: string;
  cuit: string;
  razonSocial: string;
  /** Domicilio fiscal (solo Factura A). */
  domicilio: string;
  localidad: string;
  provincia: string;
  codigoPostal: string;
}

export const FACTURACION_VACIA: DatosFacturacion = {
  tipo: 'consumidor', dni: '', cuit: '', razonSocial: '',
  domicilio: '', localidad: '', provincia: 'Mendoza', codigoPostal: '',
};

const soloDigitos = (v: string) => v.replace(/\D/g, '');

/** DNI argentino: 7 u 8 dígitos. */
export const dniValido = (v: string) => /^\d{7,8}$/.test(soloDigitos(v));

/** CUIT/CUIL: 11 dígitos, prefijo válido y dígito verificador (módulo 11). */
export function cuitValido(v: string): boolean {
  const d = soloDigitos(v);
  if (!/^(20|23|24|25|26|27|30|33|34)\d{9}$/.test(d)) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((acc, p, i) => acc + p * Number(d[i]), 0);
  const resto = 11 - (suma % 11);
  const verificador = resto === 11 ? 0 : resto === 10 ? 9 : resto;
  return verificador === Number(d[10]);
}

/** Código postal: 4 dígitos (5500) o CPA (M5500ABC). */
export const codigoPostalValido = (v: string) => /^(\d{4}|[A-Z]\d{4}[A-Z]{3})$/i.test(v.trim());

/** "20123456786" → "20-12345678-6" */
export const formatoCuit = (v: string) => {
  const d = soloDigitos(v).slice(0, 11);
  return d.length <= 2 ? d : d.length <= 10 ? `${d.slice(0, 2)}-${d.slice(2)}` : `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}`;
};

export type CampoFacturacion = 'dni' | 'cuit' | 'razonSocial' | 'domicilio' | 'localidad' | 'codigoPostal';
export type ErroresFacturacion = Partial<Record<CampoFacturacion, string>>;

export function validarFacturacion(f: DatosFacturacion): ErroresFacturacion {
  if (f.tipo === 'consumidor') {
    return dniValido(f.dni) ? {} : { dni: 'Ingresá tu DNI (7 u 8 números, sin puntos).' };
  }
  const e: ErroresFacturacion = {};
  if (!cuitValido(f.cuit)) e.cuit = 'Revisá el CUIT: tiene que tener 11 números y ser válido.';
  if (f.razonSocial.trim().length < 2) e.razonSocial = 'Ingresá la razón social.';
  if (f.domicilio.trim().length < 4) e.domicilio = 'Ingresá calle y número.';
  if (f.localidad.trim().length < 2) e.localidad = 'Ingresá la localidad.';
  if (!codigoPostalValido(f.codigoPostal)) e.codigoPostal = 'Código postal inválido (ej: 5500).';
  return e;
}

/** Atributos del carrito de Shopify (quedan en el pedido como note attributes). */
export function aAtributos(f: DatosFacturacion): { key: string; value: string }[] {
  if (f.tipo === 'consumidor') {
    return [
      { key: 'tipo_factura', value: 'B - Consumidor final' },
      { key: 'dni', value: soloDigitos(f.dni) },
    ];
  }
  return [
    { key: 'tipo_factura', value: 'A' },
    { key: 'cuit', value: soloDigitos(f.cuit) },
    { key: 'razon_social', value: f.razonSocial.trim() },
    { key: 'domicilio_fiscal', value: f.domicilio.trim() },
    { key: 'localidad', value: f.localidad.trim() },
    { key: 'provincia', value: f.provincia },
    { key: 'codigo_postal', value: f.codigoPostal.trim().toUpperCase() },
  ];
}

// ── Medio de pago elegido en el carrito ──────────────────────────────────────
// Shopify no descuenta según el medio de pago: lo hace la app Scala Discounts (descuento automático
// "15% OFF pagando con transferencia o efectivo", 15% del pedido). Se activa con el atributo de
// carrito `_scaladiscount` = id del descuento en Scala ("1" = Descuento n.º 1): con él, el checkout
// aplica el 15% y muestra solo Depósito Bancario y Efectivo en sucursal; sin él, precio de lista y
// todos los medios (tarjeta con Mobbex). Si se cambia el descuento en Scala, revisar el id.
export type MedioPago = 'transferencia' | 'tarjeta';
export const ATRIBUTO_DESCUENTO_SCALA = { key: '_scaladiscount', value: '1' };
export const MEDIOS_PAGO: Record<MedioPago, string> = {
  transferencia: 'Transferencia o efectivo (15% OFF)',
  tarjeta: 'Tarjeta',
};
