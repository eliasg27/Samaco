// Lo que devuelve GET /api/cuenta/pedidos.
export type TonoEstado = 'espera' | 'ok' | 'mal';

/** Paso del seguimiento (recibido, pago, listo, entregado). */
export interface Paso { titulo: string; hecho: boolean; fecha?: string }
/** Cambio de estado que se avisa en la campanita. */
export interface Novedad { fecha: string; titulo: string; detalle: string }

export interface Compra {
  /** Identificador para enlazar (/cuenta#1021). */
  id: string;
  /** "#1021", o null si el pago todavía no generó el pedido (en revisión o rechazado). */
  numero: string | null;
  fecha: string;
  estado: string;
  detalle: string;
  tono: TonoEstado;
  /** Vacío si se canceló o el pago todavía no generó el pedido. */
  pasos: Paso[];
  novedades: Novedad[];
  total: number;
  medio: string;
  entrega: string;
  productos: { titulo: string; cantidad: number; total: number; imagen?: string }[];
  envio: number;
  /** Datos para transferir (solo si falta pagar). */
  instrucciones?: string;
  /** Solo en transferencias sin acreditar: si ya subió el comprobante. */
  comprobante?: 'falta' | 'enviado';
  /** Entregado, cancelado o reembolsado: se muestra cerrado. */
  terminado?: boolean;
  /** Pedidos de ayuda o arrepentimiento: "AR-7K2M9XQ · Me arrepentí de la compra". */
  solicitudes?: string[];
  seguimiento?: { numero: string; url?: string }[];
}

export interface Cuenta {
  email: string;
  nombre: string;
  apellido: string;
  telefono: string;
  compras: Compra[];
}
