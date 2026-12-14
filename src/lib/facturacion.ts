// Datos de facturación y contacto que se piden en el carrito, antes de ir al checkout de Shopify (que no se modifica).
// Viajan al pedido como atributos del carrito (cartCreate attributes) y se ven en el admin en "Detalles adicionales";
// el connector de PalJet los lee para facturar. Nombres de los atributos: ver `aAtributos`.
// El domicilio de ENVÍO no se pide acá: lo carga el cliente en el checkout de Shopify si elige envío.

export type TipoFactura = 'consumidor' | 'a';
export type CondicionIva = 'responsable-inscripto' | 'monotributo' | 'exento';

export const CONDICIONES_IVA: Record<CondicionIva, string> = {
  'responsable-inscripto': 'Responsable Inscripto',
  monotributo: 'Monotributista',
  exento: 'IVA Exento',
};

export const PROVINCIAS = [
  'Mendoza', 'San Juan', 'San Luis', 'Buenos Aires', 'CABA', 'Catamarca', 'Chaco', 'Chubut', 'Córdoba', 'Corrientes',
  'Entre Ríos', 'Formosa', 'Jujuy', 'La Pampa', 'La Rioja', 'Misiones', 'Neuquén', 'Río Negro', 'Salta',
  'Santa Cruz', 'Santa Fe', 'Santiago del Estero', 'Tierra del Fuego', 'Tucumán',
] as const;

export interface DatosFacturacion {
  email: string;
  telefono: string;
  tipo: TipoFactura;
  dni: string;
  cuit: string;
  razonSocial: string;
  condicionIva: CondicionIva;
  /** Domicilio fiscal: obligatorio en Factura A, opcional en consumidor final. */
  domicilio: string;
  localidad: string;
  provincia: string;
  codigoPostal: string;
}

export const FACTURACION_VACIA: DatosFacturacion = {
  email: '', telefono: '', tipo: 'consumidor', dni: '', cuit: '', razonSocial: '', condicionIva: 'responsable-inscripto',
  domicilio: '', localidad: '', provincia: 'Mendoza', codigoPostal: '',
};

const soloDigitos = (v: string) => v.replace(/\D/g, '');

export const emailValido = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

/** Teléfono argentino con característica: 10 a 13 dígitos (acepta +54, 9, espacios y guiones). */
export const telefonoValido = (v: string) => { const d = soloDigitos(v); return d.length >= 10 && d.length <= 13; };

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

export type CampoFacturacion = 'email' | 'telefono' | 'dni' | 'cuit' | 'razonSocial' | 'domicilio' | 'localidad' | 'codigoPostal';
export type ErroresFacturacion = Partial<Record<CampoFacturacion, string>>;

export function validarFacturacion(f: DatosFacturacion): ErroresFacturacion {
  const e: ErroresFacturacion = {};
  if (!emailValido(f.email)) e.email = 'Ingresá un mail válido.';
  if (!telefonoValido(f.telefono)) e.telefono = 'Ingresá tu teléfono con característica (ej: 261 1234567).';
  if (f.tipo === 'consumidor') {
    if (!dniValido(f.dni)) e.dni = 'Ingresá tu DNI (7 u 8 números, sin puntos).';
    // Domicilio opcional: solo se valida el código postal si lo cargó.
    if (f.codigoPostal.trim() && !codigoPostalValido(f.codigoPostal)) e.codigoPostal = 'Código postal inválido (ej: 5500).';
    return e;
  }
  if (!cuitValido(f.cuit)) e.cuit = 'Revisá el CUIT: tiene que tener 11 números y ser válido.';
  if (f.razonSocial.trim().length < 2) e.razonSocial = 'Ingresá la razón social.';
  if (f.domicilio.trim().length < 4) e.domicilio = 'Ingresá calle y número.';
  if (f.localidad.trim().length < 2) e.localidad = 'Ingresá la localidad.';
  if (!codigoPostalValido(f.codigoPostal)) e.codigoPostal = 'Código postal inválido (ej: 5500).';
  return e;
}

/** Atributos del carrito de Shopify (quedan en el pedido como note attributes). */
export function aAtributos(f: DatosFacturacion): { key: string; value: string }[] {
  const contacto = [
    { key: 'email', value: f.email.trim() },
    { key: 'telefono', value: soloDigitos(f.telefono) },
  ];
  const domicilio = [
    { key: 'domicilio_fiscal', value: f.domicilio.trim() },
    { key: 'localidad', value: f.localidad.trim() },
    { key: 'provincia', value: f.provincia },
    { key: 'codigo_postal', value: f.codigoPostal.trim().toUpperCase() },
  ];
  if (f.tipo === 'consumidor') {
    return [
      { key: 'tipo_factura', value: 'B - Consumidor final' },
      { key: 'dni', value: soloDigitos(f.dni) },
      ...contacto,
      ...(f.domicilio.trim() ? domicilio : []),
    ];
  }
  return [
    { key: 'tipo_factura', value: 'A' },
    { key: 'cuit', value: soloDigitos(f.cuit) },
    { key: 'razon_social', value: f.razonSocial.trim() },
    { key: 'condicion_iva', value: CONDICIONES_IVA[f.condicionIva] },
    ...contacto,
    ...domicilio,
  ];
}
