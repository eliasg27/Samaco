// Cupones del pago propio: un solo uso por persona (por email y por DNI/CUIT).
// El uso queda anotado con el email y el documento hasheados. Si el pedido se cancela, el cupón se puede volver a usar.
// Transferencia y efectivo: se anota antes de crear el pedido. Tarjeta: se controla al empezar y se anota al cobrarse;
// si pagó dos veces a la vez con el mismo cupón, el segundo pedido se crea igual, con el tag `cupon-repetido`.
import { createHash } from 'node:crypto';
import { admin } from './shopify.js';
import { borrarNotas, escribirNota, leerNota } from './notas.js';
import type { Cupon } from '../../src/lib/cupon.js';

const CUPONES: Cupon[] = [
  { codigo: 'SAMACOWEB', porcentaje: 10, hasta: '2027-01-15' },
];

const NAMESPACE = 'cupones';
/** Un uso sin pedido a la vista cuenta igual durante este tiempo: Shopify tarda en mostrar un pedido nuevo. */
const ESPERA_MS = 10 * 60_000;

interface Uso { ref: string; t: number }
export interface Persona { email: string; /** DNI o CUIT */ dni: string }

export function buscarCupon(codigo: unknown): { cupon: Cupon } | { error: string } {
  const c = CUPONES.find((x) => x.codigo === String(codigo ?? '').trim().toUpperCase());
  if (!c) return { error: 'Ese cupón no existe. Revisá que esté bien escrito.' };
  if (Date.now() > Date.parse(`${c.hasta}T23:59:59.999-03:00`)) return { error: 'Ese cupón ya venció.' };
  return { cupon: c };
}

/** Las variantes del mismo Gmail (puntos, +algo) y el CUIT personal de un mismo DNI cuentan como la misma persona. */
export function clavesDe(codigo: string, p: Persona): string[] {
  let [usuario, dominio = ''] = p.email.trim().toLowerCase().split('@');
  usuario = usuario.split('+')[0];
  if (dominio === 'gmail.com' || dominio === 'googlemail.com') { usuario = usuario.replace(/\./g, ''); dominio = 'gmail.com'; }
  const n = p.dni.replace(/\D/g, '');
  const documento = n.length === 11 && n.startsWith('2') ? n.slice(2, 10) : n.padStart(8, '0');
  const hash = (v: string) => createHash('sha256').update(v).digest('hex').slice(0, 32);
  return [`${codigo}-e-${hash(`${usuario}@${dominio}`)}`, `${codigo}-d-${hash(documento)}`];
}

async function vigente(u: Uso): Promise<boolean> {
  const { orders: { nodes } } = await admin<{ orders: { nodes: { cancelledAt: string | null }[] } }>(
    'query($q: String!) { orders(first: 5, query: $q) { nodes { cancelledAt } } }', { q: `tag:'ref-${u.ref}' OR tag:'mbx-${u.ref}'` });
  return nodes.length ? nodes.some((o) => !o.cancelledAt) : Date.now() - u.t < ESPERA_MS;
}

export async function cuponUsado(codigo: string, p: Persona): Promise<boolean> {
  for (const k of clavesDe(codigo, p)) {
    const n = await leerNota<Uso>(NAMESPACE, k);
    if (n && await vigente(n.valor)) return true;
  }
  return false;
}

/** Anota el uso para el pedido `ref`. false = esa persona ya lo usó en otro pedido. Repetirlo con la misma `ref` no molesta. */
export async function usarCupon(codigo: string, p: Persona, ref: string): Promise<boolean> {
  const mias: string[] = [];
  try {
    for (const k of clavesDe(codigo, p)) {
      const n = await leerNota<Uso>(NAMESPACE, k);
      if (n?.valor.ref === ref) continue;
      if ((n && await vigente(n.valor)) || !await escribirNota(NAMESPACE, k, { ref, t: Date.now() } satisfies Uso, n?.digest ?? null)) {
        await borrarNotas(NAMESPACE, mias);
        return false;
      }
      mias.push(k);
    }
    return true;
  } catch (e) {
    await borrarNotas(NAMESPACE, mias).catch(() => {});
    throw e;
  }
}

/** El pedido no se creó: la persona puede volver a usarlo. */
export async function soltarCupon(codigo: string, p: Persona, ref: string): Promise<void> {
  for (const k of clavesDe(codigo, p)) {
    const n = await leerNota<Uso>(NAMESPACE, k);
    if (n?.valor.ref === ref) await borrarNotas(NAMESPACE, [k]);
  }
}
