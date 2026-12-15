// /cuenta — ingreso con código por email y "Mis compras" con el estado de cada pedido.
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { motion } from 'motion/react';
import { ChevronDown, LogOut, Mail, RefreshCw } from 'lucide-react';
import { api, borrarDestino, cerrarSesion, completarLogin, cuentasDisponibles, haySesion, iniciarLogin, olvidarSesion } from '../lib/sesion';
import type { Compra, Cuenta, TonoEstado } from './types';

const fmt = (n: number) => '$' + n.toLocaleString('es-AR', { maximumFractionDigits: 2 });
const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' });
const TONO: Record<TonoEstado, string> = {
  espera: 'bg-amber-100 text-amber-900', ok: 'bg-emerald-100 text-emerald-900', mal: 'bg-slate-200 text-slate-700',
};

const Marco = ({ children }: { children: ReactNode }) => (
  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="container mx-auto px-4 max-w-3xl py-10">{children}</motion.div>
);

/** Formulario de ingreso. `volver` = página a la que se sigue después de poner el código. */
export function Ingreso({ aviso, volver = '/cuenta', titulo = 'Ingresá a tu cuenta', texto = 'Mirá el estado de tus compras y guardá tus productos favoritos.' }: {
  aviso?: string | null; volver?: string; titulo?: string; texto?: string;
}) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(aviso ?? null);
  const [yendo, setYendo] = useState(false);
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setError('Revisá el email.'); return; }
    setError(null);
    setYendo(true);
    try { await iniciarLogin(email, volver); } catch { setYendo(false); setError('No pudimos abrir el ingreso. Probá de nuevo.'); }
  };
  return (
    <form onSubmit={enviar} noValidate className="max-w-md mx-auto bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-black text-slate-800">{titulo}</h1>
        <p className="text-sm text-slate-600 mt-1">{texto} Te mandamos un código por mail, sin contraseña. Si es tu primera vez, la cuenta se crea sola.</p>
      </div>
      <label className="block">
        <span className="block text-sm font-bold text-slate-700 mb-1">Email</span>
        <input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)}
          className="w-full bg-white border-2 border-slate-200 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-[#1B4F8C]" />
      </label>
      {error && <p role="alert" className="text-sm font-semibold text-red-600">{error}</p>}
      <button type="submit" disabled={yendo || !cuentasDisponibles}
        className="w-full flex items-center justify-center gap-2 bg-[#1B4F8C] hover:bg-[#163f70] disabled:opacity-60 text-white font-black rounded-xl py-3">
        <Mail className="w-4 h-4" />{yendo ? 'Abriendo…' : 'Recibir código'}
      </button>
      {!cuentasDisponibles && <p className="text-xs text-slate-500">El ingreso no está disponible en este momento.</p>}
    </form>
  );
}

function Tarjeta({ c }: { c: Compra }) {
  return (
    <li className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div>
          <h2 className="font-black text-slate-800">{c.numero ? `Pedido ${c.numero}` : 'Compra con tarjeta'}</h2>
          <p className="text-xs text-slate-500">{fecha(c.fecha)}</p>
        </div>
        <p className="text-lg font-black text-slate-800">{fmt(c.total)}</p>
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
        <span className={`rounded-full px-2.5 py-1 text-xs font-black ${TONO[c.tono]}`}>{c.estado}</span>{c.detalle}
      </p>
      {c.instrucciones && <p className="mt-3 rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-slate-700 whitespace-pre-line">{c.instrucciones}</p>}
      {c.seguimiento?.map(s => (
        <p key={s.numero} className="mt-2 text-sm text-slate-600">Seguimiento: {s.url
          ? <a href={s.url} target="_blank" rel="noreferrer" className="font-bold text-[#1B4F8C] underline">{s.numero}</a>
          : <strong>{s.numero}</strong>}</p>
      ))}
      <details className="group mt-3 border-t border-slate-100 pt-3">
        <summary className="cursor-pointer list-none flex items-center gap-1 text-sm font-bold text-[#1B4F8C]">
          Ver detalle<ChevronDown className="w-4 h-4 transition-transform group-open:rotate-180" />
        </summary>
        <ul className="mt-3 space-y-2">
          {c.productos.map((p, i) => (
            <li key={i} className="flex items-center gap-3 text-sm text-slate-700">
              {p.imagen && <img src={p.imagen} alt="" className="w-11 h-11 rounded-lg object-contain bg-slate-50" />}
              <span className="flex-1 min-w-0">{p.titulo}{p.cantidad > 1 && <span className="text-slate-500"> ×{p.cantidad}</span>}</span>
              <span className="font-bold">{fmt(p.total)}</span>
            </li>
          ))}
          {c.envio > 0 && <li className="flex justify-between text-sm text-slate-700"><span>Envío</span><span className="font-bold">{fmt(c.envio)}</span></li>}
        </ul>
        <dl className="mt-3 text-sm text-slate-600 space-y-1">
          {c.medio && <div><dt className="inline font-bold">Pago: </dt><dd className="inline">{c.medio}</dd></div>}
          {c.entrega && <div><dt className="inline font-bold">Entrega: </dt><dd className="inline">{c.entrega}</dd></div>}
        </dl>
      </details>
    </li>
  );
}

export function CuentaView() {
  // Si llegó por tocar un corazón, después de ingresar vuelve a donde estaba.
  const desde = useLocation().state as { favorito?: boolean; volver?: string } | null;
  const [cuenta, setCuenta] = useState<Cuenta | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ingreso' | 'lista' | 'error'>(haySesion() ? 'cargando' : 'ingreso');
  const [aviso, setAviso] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setEstado('cargando');
    try {
      const r = await api<Cuenta>('/api/cuenta/pedidos');
      if (r.status === 401) { olvidarSesion(); setAviso('Tu sesión venció. Ingresá de nuevo.'); setEstado('ingreso'); return; }
      if (r.status !== 200) throw new Error();
      setCuenta(r.body);
      setEstado('lista');
    } catch { setEstado('error'); }
  }, []);
  useEffect(() => { if (haySesion()) cargar(); }, [cargar]);

  if (estado === 'ingreso') return (
    <Marco>
      {desde?.favorito
        ? <Ingreso aviso={aviso} volver={desde.volver} titulo="Guardá tus favoritos" texto="Ingresá y el producto queda guardado en tu cuenta, para verlo desde cualquier dispositivo." />
        : <Ingreso aviso={aviso} />}
    </Marco>
  );
  return (
    <Marco>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-black text-slate-800">Mis compras</h1>
          {cuenta && <p className="text-sm text-slate-500 break-all">{cuenta.email}</p>}
        </div>
        <div className="flex gap-4 text-sm font-bold text-slate-600">
          <button onClick={cargar} disabled={estado === 'cargando'} className="flex items-center gap-1.5 hover:text-[#1B4F8C] disabled:opacity-50"><RefreshCw className="w-4 h-4" />Actualizar</button>
          <button onClick={() => cerrarSesion()} className="flex items-center gap-1.5 hover:text-[#1B4F8C]"><LogOut className="w-4 h-4" />Salir</button>
        </div>
      </div>
      {estado === 'error' ? (
        <p role="alert" className="text-slate-700">No pudimos cargar tus compras. Tocá “Actualizar” para probar de nuevo.</p>
      ) : !cuenta ? <p className="text-slate-600 font-semibold">Cargando tus compras…</p>
        : cuenta.compras.length ? <ul className="space-y-4">{cuenta.compras.map((c, i) => <Tarjeta key={c.numero ?? `pago-${i}`} c={c} />)}</ul>
        : <p className="text-slate-700">Todavía no hay compras con este email. Si compraste con otro, salí e ingresá con ese.</p>}
    </Marco>
  );
}

/** Vuelta del login de Shopify cuando no se ingresó desde el Círculo. Recarga el sitio para que toda la página vea la sesión. */
export function VueltaCuenta({ destino }: { destino: string }) {
  const [error, setError] = useState<string | null>(null);
  const hecho = useRef(false);
  useEffect(() => {
    if (hecho.current) return;
    hecho.current = true;
    completarLogin(new URLSearchParams(location.search))
      .catch(() => 'No pudimos conectarnos. Probá de nuevo.')
      .then(e => { if (e) setError(e); else { borrarDestino(); location.replace(destino); } });
  }, [destino]);
  return <Marco>{error ? <Ingreso aviso={error} volver={destino} /> : <p className="text-center text-slate-600 font-semibold">Ingresando…</p>}</Marco>;
}
