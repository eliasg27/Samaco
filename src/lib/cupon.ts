// Cupones de descuento del pago propio (/pagar). Lo comparten la pantalla y la API; la lista y el control de uso, en api/_lib/cupones.ts.
export interface Cupon { codigo: string; porcentaje: number; /** Último día válido, inclusive (AAAA-MM-DD, hora de Argentina). */ hasta: string }

/** Pesos que descuenta sobre los productos, al precio que se paga con ese medio. Nunca sobre el envío. */
export const montoCupon = (productos: number, cupon?: Pick<Cupon, 'porcentaje'> | null) =>
  (cupon ? Math.round(productos * cupon.porcentaje / 100) : 0);
