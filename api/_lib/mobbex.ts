// Cliente de Mobbex para las funciones de Vercel (nunca desde el navegador).
//
// Variables (Vercel → Settings → Environment Variables; en local, .env.local). SIN prefijo VITE_: son secretas.
//   MOBBEX_API_KEY        clave de la aplicación "Samaco Checkout" (header x-api-key)
//   MOBBEX_ACCESS_TOKEN   token de la entidad Samaco (header x-access-token)
//   MOBBEX_LIVE           "1" para cobrar de verdad. Si falta, todo corre en modo de prueba (test: true).
//
// Docs: https://mobbex.dev/checkout · https://mobbex.dev/webhooks · https://mobbex.dev/consulta-de-operaciones-y-childs
import { createHmac, timingSafeEqual } from 'node:crypto';

const API = 'https://api.mobbex.com';

function env(nombre: string): string {
  const v = process.env[nombre];
  if (!v) throw new Error(`Falta la variable ${nombre}`);
  return v;
}

/** Modo de prueba salvo que MOBBEX_LIVE=1: con test:true Mobbex no mueve plata. */
export const modoTest = () => process.env.MOBBEX_LIVE !== '1';

const cabeceras = () => ({ 'x-api-key': env('MOBBEX_API_KEY'), 'x-access-token': env('MOBBEX_ACCESS_TOKEN') });

export interface DatosCheckout {
  total: number;
  descripcion: string;
  /** Único por operación: Mobbex no deja dos pagos aprobados con la misma referencia. */
  referencia: string;
  cliente: { nombre: string; email: string; dni: string; telefono?: string };
  urlRetorno: string;
  urlWebhook: string;
  /** Dominio de la página donde se abre la ventana de Mobbex (modo embebido). */
  dominio: string;
}

/** Crea la ventana de pago de Mobbex. Ahí el cliente elige tarjeta y cuotas y ve el total final. */
export async function crearCheckout(d: DatosCheckout): Promise<{ id: string; url: string }> {
  const res = await fetch(`${API}/p/checkout`, {
    method: 'POST',
    headers: { ...cabeceras(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      total: Number(d.total.toFixed(2)),
      currency: 'ARS',
      description: d.descripcion,
      reference: d.referencia,
      test: modoTest(),
      return_url: d.urlRetorno,
      webhook: d.urlWebhook,
      // El tiempo para pagar: pasada la hora, el link deja de servir (el pedido todavía no existe en Shopify).
      timeout: 60,
      // Embebido: la ventana se abre sobre /pagar, sin salir del sitio (https://mobbex.dev/integracion-embebida).
      // El modo "transparente" (formulario propio) exige certificación PCI DSS y habilitación de Mobbex.
      options: { embed: true, embedVersion: '1.2.0', domain: d.dominio, theme: { colors: { primary: '#1B4F8C' } } },
      customer: {
        email: d.cliente.email,
        name: d.cliente.nombre,
        identification: d.cliente.dni,
        ...(d.cliente.telefono ? { phone: d.cliente.telefono } : {}),
      },
    }),
  });
  const json = await res.json().catch(() => ({})) as { result?: boolean; data?: { id?: string; url?: string }; error?: string };
  if (!res.ok || !json.result || !json.data?.url) {
    throw new Error(`Mobbex rechazó el checkout (${res.status}): ${String(json.error ?? '').slice(0, 200)}`);
  }
  return { id: json.data.id ?? '', url: json.data.url };
}

export interface PagoMobbex {
  /** 200 = aprobado. 2 = en espera (cupón). 400+ = rechazado o error. */
  codigo: string;
  texto: string;
  /** Lo que realmente se cobró, con el descuento o el interés del plan de cuotas. */
  total: number;
  referencia: string;
  idOperacion: string;
  medio: string;
  cuotas: number;
  cuotasDescripcion: string;
}

/**
 * Consulta el estado REAL de una operación por su referencia. El webhook no se firma, así que nunca se confía
 * en lo que trae: se vuelve a preguntar a Mobbex antes de crear el pedido.
 */
export async function consultarPago(referencia: string): Promise<PagoMobbex | null> {
  const form = new FormData();
  form.append('id', referencia);
  const res = await fetch(`${API}/2.0/transactions/status`, { method: 'POST', headers: cabeceras(), body: form });
  const json = await res.json().catch(() => null) as { result?: boolean; data?: { transaction?: { payment?: any } } } | null;
  const p = json?.data?.transaction?.payment;
  if (!res.ok || !json?.result || !p) return null;
  return {
    codigo: String(p.status?.code ?? ''),
    texto: String(p.status?.text ?? ''),
    total: Number(p.total),
    referencia: String(p.reference ?? referencia),
    idOperacion: String(p.id ?? ''),
    medio: String(p.source?.name ?? ''),
    cuotas: Number(p.source?.installment?.count ?? 1),
    cuotasDescripcion: String(p.source?.installment?.description ?? ''),
  };
}

// ── Firma del pedido pendiente ───────────────────────────────────────────────
// El detalle del pedido (productos, datos del cliente) viaja en la URL del webhook, firmado: así no hace
// falta una base de datos, y nadie puede inventar un pedido con otro contenido.
const firmar = (texto: string) => createHmac('sha256', env('MOBBEX_ACCESS_TOKEN')).update(texto).digest('base64url');

export function sellar<T>(datos: T): string {
  const cuerpo = Buffer.from(JSON.stringify(datos)).toString('base64url');
  return `${cuerpo}.${firmar(cuerpo)}`;
}

export function abrir<T>(sellado: string | null): T | null {
  if (!sellado) return null;
  const [cuerpo, firma] = sellado.split('.');
  if (!cuerpo || !firma) return null;
  const esperada = Buffer.from(firmar(cuerpo));
  const recibida = Buffer.from(firma);
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return null;
  try { return JSON.parse(Buffer.from(cuerpo, 'base64url').toString()) as T; } catch { return null; }
}
