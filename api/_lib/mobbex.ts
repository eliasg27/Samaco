// Cliente de Mobbex para las funciones de Vercel (nunca desde el navegador).
//
// Variables (Vercel → Settings → Environment Variables; en local, .env.local). SIN prefijo VITE_: son secretas.
//   MOBBEX_API_KEY        clave de la aplicación "Samaco Checkout" (header x-api-key)
//   MOBBEX_ACCESS_TOKEN   token de la entidad Samaco (header x-access-token)
//   MOBBEX_LIVE           "1" para cobrar de verdad. Si falta, todo corre en modo de prueba (test: true).
//
// Docs: https://mobbex.dev/checkout · https://mobbex.dev/webhooks · https://mobbex.dev/consulta-de-operaciones-y-childs
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { PlanTarjeta } from '../../src/lib/planes.js';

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
  /** Con envío: solo las tarjetas y las cuotas del plan elegido, porque el total ya está calculado para ese plan. */
  solo?: { sources: string[]; installments: string[] };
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
      ...d.solo,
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

interface Fuente {
  source: { name: string; reference: string };
  installments?: { list?: { reference: string; totals: { installment: { count: number }; financial?: { percentage?: number } } }[] };
}

const MARCAS: Record<string, string> = { visa: 'Visa', mastercard: 'Mastercard', maestro: 'Maestro', naranja: 'Naranja', amex: 'American Express', cabal: 'Cabal' };

/** Planes vigentes en la consola de Mobbex, agrupados por cuotas y descuento o interés. */
export async function planesDisponibles(total: number): Promise<(PlanTarjeta & { sources: string[]; installments: string[] })[]> {
  const res = await fetch(`${API}/p/sources?total=${total.toFixed(2)}`, { headers: cabeceras() });
  const json = await res.json().catch(() => null) as { result?: boolean; data?: Fuente[] } | null;
  if (!res.ok || !json?.result || !json.data) throw new Error(`Mobbex no informó los planes (${res.status})`);
  const grupos = new Map<string, PlanTarjeta & { sources: string[]; installments: string[] }>();
  for (const { source, installments } of json.data) {
    for (const p of installments?.list ?? []) {
      const cuotas = p.totals.installment.count, porcentaje = p.totals.financial?.percentage ?? 0;
      const id = `${cuotas}:${porcentaje}`;
      const g = grupos.get(id) ?? { id, cuotas, porcentaje, titulo: '', tarjetas: [], sources: [], installments: [] };
      const marca = MARCAS[source.reference.split('.')[0]] ?? source.name;
      if (!g.tarjetas.includes(marca)) g.tarjetas.push(marca);
      if (!g.sources.includes(source.reference)) g.sources.push(source.reference);
      if (!g.installments.includes(p.reference)) g.installments.push(p.reference);
      grupos.set(id, g);
    }
  }
  return [...grupos.values()].map((g) => ({
    ...g,
    titulo: g.cuotas > 1 ? `${g.cuotas} cuotas ${g.porcentaje > 0 ? 'fijas' : 'sin interés'}`
      : g.sources.every((s) => /debit|prepaid|maestro/.test(s)) ? 'Débito o prepaga' : 'Crédito en 1 pago',
  })).sort((a, b) => a.cuotas - b.cuotas || a.porcentaje - b.porcentaje);
}

export interface PagoMobbex {
  /** Código de estado de Mobbex: ver aprobado(). Menos de 200 = en espera; 400 o más = rechazado o error. */
  codigo: string;
  /** Lo que realmente se cobró, con el descuento o el interés del plan de cuotas. */
  total: number;
  referencia: string;
  idOperacion: string;
  medio: string;
  cuotas: number;
  cuotasDescripcion: string;
}

/** Pagada, aceptada, retenida, en liquidación o acreditada (https://mobbex.dev/codigos-de-estado). */
export const aprobado = (codigo: string) => Number(codigo) >= 200 && Number(codigo) < 400;

interface Operacion {
  uid: string; reference: string; status: string; total: number; sourceName?: string; created: string;
  totals?: { installment?: { count?: number } };
}

/**
 * Consulta el estado REAL de una operación por nuestra referencia. El webhook no se firma, así que nunca se confía
 * en lo que trae: se vuelve a preguntar a Mobbex antes de crear el pedido.
 * Se usa /p/entity/operations porque /2.0/transactions/status solo busca por el id de Mobbex: con la referencia
 * responde "no se encontraron datos" aunque el pago exista. Las operaciones de prueba piden test=true.
 * null = todavía no hay ninguna operación. Si Mobbex falla, tira error (no es lo mismo que "no pagó").
 */
export async function consultarPago(referencia: string): Promise<PagoMobbex | null> {
  const q = new URLSearchParams({ page: '0', limit: '20', reference: referencia, ...(modoTest() ? { test: 'true' } : {}) });
  const res = await fetch(`${API}/p/entity/operations?${q}`, { headers: cabeceras() });
  const json = await res.json().catch(() => null) as { result?: boolean; data?: Operacion[] | { docs?: Operacion[]; operations?: Operacion[] } } | null;
  if (!res.ok || !json?.result) throw new Error(`Mobbex no respondió la consulta del pago (${res.status})`);
  const lista = Array.isArray(json.data) ? json.data : json.data?.docs ?? json.data?.operations ?? [];
  // Puede haber varios intentos con la misma referencia (rechazado y después aprobado): vale el aprobado, si no el último.
  const ops = lista.filter((o) => o.reference === referencia).sort((a, b) => b.created.localeCompare(a.created));
  const o = ops.find((x) => aprobado(x.status)) ?? ops[0];
  if (!o) return null;
  const cuotas = o.totals?.installment?.count ?? 1;
  return {
    codigo: String(o.status),
    total: Number(o.total),
    referencia: o.reference,
    idOperacion: o.uid,
    medio: o.sourceName ?? '',
    cuotas,
    cuotasDescripcion: cuotas === 1 ? '1 pago' : `${cuotas} cuotas`,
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
