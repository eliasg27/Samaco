// Compras y novedades del cliente logueado, compartidas por la campanita del header y "Mis compras".
// Se actualizan solas: al volver a la pestaña y cada un minuto mientras está a la vista.
import { useEffect, useSyncExternalStore } from 'react';
import { api, EVENTO_SESION, haySesion, olvidarSesion } from '../lib/sesion';
import type { Compra, Cuenta, Novedad } from './types';

const CADA_MS = 60_000;
const KEY_VISTAS = 'samaco_novedades_vistas';

interface Estado {
  cuenta: Cuenta | null;
  estado: 'sin-sesion' | 'cargando' | 'lista' | 'error';
  vencida: boolean;
  vistas: string[];
}

function leerVistas(): string[] {
  try { return JSON.parse(localStorage.getItem(KEY_VISTAS) ?? '[]'); } catch { return []; }
}

let actual: Estado = { cuenta: null, estado: haySesion() ? 'cargando' : 'sin-sesion', vencida: false, vistas: leerVistas() };
const oyentes = new Set<() => void>();
const cambiar = (c: Partial<Estado>) => { actual = { ...actual, ...c }; oyentes.forEach((f) => f()); };

let enCurso: Promise<void> | null = null;
let ultima = 0;

export function actualizarCompras(): Promise<void> {
  if (!haySesion()) { cambiar({ cuenta: null, estado: 'sin-sesion' }); return Promise.resolve(); }
  return enCurso ??= (async () => {
    if (!actual.cuenta) cambiar({ estado: 'cargando' });
    try {
      const r = await api<Cuenta>('/api/cuenta/pedidos');
      if (r.status === 401) { olvidarSesion(); cambiar({ cuenta: null, estado: 'sin-sesion', vencida: true }); return; }
      if (r.status !== 200) throw new Error();
      cambiar({ cuenta: r.body, estado: 'lista', vencida: false });
    } catch { if (!actual.cuenta) cambiar({ estado: 'error' }); }
    finally { ultima = Date.now(); enCurso = null; }
  })();
}

/** Consulta solo si pasó el minuto y la pestaña está a la vista. */
const revisar = () => {
  if (haySesion() && document.visibilityState === 'visible' && Date.now() - ultima >= CADA_MS - 1000) void actualizarCompras();
};

const suscribir = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f); }; };
export const useCompras = () => useSyncExternalStore(suscribir, () => actual);

/** Mantiene las compras al día. Se usa una sola vez, en el header. */
export function useActualizacionDeCompras() {
  useEffect(() => {
    const entrar = () => { void actualizarCompras(); };
    if (haySesion()) entrar();
    const reloj = setInterval(revisar, CADA_MS);
    document.addEventListener('visibilitychange', revisar);
    window.addEventListener(EVENTO_SESION, entrar);
    return () => {
      clearInterval(reloj);
      document.removeEventListener('visibilitychange', revisar);
      window.removeEventListener(EVENTO_SESION, entrar);
    };
  }, []);
}

export interface NovedadDeCompra extends Novedad { clave: string; compra: Compra; nueva: boolean }

/** Novedades de todas las compras, la más reciente primero. */
export function novedadesDe({ cuenta, vistas }: Estado): NovedadDeCompra[] {
  return (cuenta?.compras ?? [])
    .flatMap((compra) => compra.novedades.map((n) => {
      const clave = `${compra.id}|${n.titulo}`;
      return { ...n, clave, compra, nueva: !vistas.includes(clave) };
    }))
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
    .slice(0, 20);
}

export function marcarVistas(claves: string[]) {
  const vistas = [...new Set([...claves, ...actual.vistas])].slice(0, 300);
  if (vistas.length === actual.vistas.length) return;
  try { localStorage.setItem(KEY_VISTAS, JSON.stringify(vistas)); } catch { /* storage bloqueado */ }
  cambiar({ vistas });
}
