// Datos de facturación que se piden en el carrito, antes de ir al checkout de Shopify (que no se modifica).
// Viajan al pedido como atributos del carrito (cartCreate attributes) y se ven en el admin en "Detalles adicionales";
// el connector de PalJet los lee para facturar. Nombres de los atributos: ver `aAtributos`.

export type TipoFactura = 'consumidor' | 'a';
export type CondicionIva = 'responsable-inscripto' | 'monotributo' | 'exento';

export const CONDICIONES_IVA: Record<CondicionIva, string> = {
  'responsable-inscripto': 'Responsable Inscripto',
  monotributo: 'Monotributista',
  exento: 'IVA Exento',
};

export interface DatosFacturacion {
  tipo: TipoFactura;
  dni: string;
  cuit: string;
  razonSocial: string;
  condicionIva: CondicionIva;
}

export const FACTURACION_VACIA: DatosFacturacion = {
  tipo: 'consumidor', dni: '', cuit: '', razonSocial: '', condicionIva: 'responsable-inscripto',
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

/** "20123456786" → "20-12345678-6" */
export const formatoCuit = (v: string) => {
  const d = soloDigitos(v).slice(0, 11);
  return d.length <= 2 ? d : d.length <= 10 ? `${d.slice(0, 2)}-${d.slice(2)}` : `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}`;
};

export type ErroresFacturacion = Partial<Record<'dni' | 'cuit' | 'razonSocial', string>>;

export function validarFacturacion(f: DatosFacturacion): ErroresFacturacion {
  if (f.tipo === 'consumidor') {
    return dniValido(f.dni) ? {} : { dni: 'Ingresá tu DNI (7 u 8 números, sin puntos).' };
  }
  const e: ErroresFacturacion = {};
  if (!cuitValido(f.cuit)) e.cuit = 'Revisá el CUIT: tiene que tener 11 números y ser válido.';
  if (f.razonSocial.trim().length < 2) e.razonSocial = 'Ingresá la razón social.';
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
    { key: 'condicion_iva', value: CONDICIONES_IVA[f.condicionIva] },
  ];
}
