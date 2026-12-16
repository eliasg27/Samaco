// Motivos del formulario de postventa. Los usan la página y la API; los textos coinciden con las opciones del
// metaobjeto "Solicitud de postventa" (scripts/postventa-setup.mjs).
export const TIPOS = {
  arrepentimiento: 'Me arrepentí de la compra',
  falla: 'Llegó roto, fallado o equivocado',
  faltante: 'Faltó algo en la entrega',
  cambio: 'Quiero cambiar un producto',
  garantia: 'Garantía',
  factura: 'Factura o datos de facturación',
  otro: 'Otra consulta',
} as const;
export type TipoSolicitud = keyof typeof TIPOS;
export const esTipo = (t: unknown): t is TipoSolicitud => typeof t === 'string' && Object.hasOwn(TIPOS, t);

export interface DatosSolicitud {
  tipo: TipoSolicitud;
  nombre: string;
  /** Email o teléfono: con uno alcanza. */
  contacto: string;
  /** Opcional: el arrepentimiento no puede exigir más datos que los necesarios. */
  pedido: string;
  mensaje: string;
}

export function errorSolicitud(d: DatosSolicitud): string | null {
  if (!d.nombre.trim()) return 'Escribí tu nombre.';
  if (!/^\S+@\S+\.\S+$/.test(d.contacto.trim()) && d.contacto.replace(/\D/g, '').length < 8) return 'Escribí un email o un teléfono con característica.';
  if (d.tipo !== 'arrepentimiento' && !d.mensaje.trim()) return 'Contanos qué pasó.';
  return null;
}
