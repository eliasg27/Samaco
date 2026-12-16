// /cuenta — ingreso con código por email y "Mis compras" con el estado de cada pedido.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { motion } from 'motion/react';
import { Check, ChevronDown, LogOut, Mail, RefreshCw } from 'lucide-react';
import { borrarDestino, cerrarSesion, completarLogin, cuentasDisponibles, iniciarLogin } from '../lib/sesion';
import { paths } from '../routes';
import { actualizarCompras, useCompras } from './compras';
import { Comprobante } from './Comprobante';
import type { Compra, Paso, TonoEstado } from './types';

const fmt = (n: number) => '$' + n.toLocaleString('es-AR', { maximumFractionDigits: 2 });
const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' });
const TONO: Record<TonoEstado, string> = {
  espera: 'bg-amber-100 text-amber-900', ok: 'bg-emerald-100 text-emerald-900', mal: 'bg-slate-200 text-slate-700',
};

const Marco = ({ children }: { children: ReactNode }) => (
  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="container mx-auto px-4 max-w-3xl py-10">{children}</motion.div>
);

/** Invitación a ingresar. El mail se pide una sola vez, en la página de Shopify. `volver` = a dónde seguir después del código. */
export function Ingreso({ aviso, volver = '/cuenta', titulo = 'Ingresá a tu cuenta', texto = 'Mirá el estado de tus compras y guardá tus productos favoritos.' }: {
  aviso?: string | null; volver?: string; titulo?: string; texto?: string;
}) {
  const [error, setError] = useState<string | null>(aviso ?? null);
  const [yendo, setYendo] = useState(false);
  // Si vuelve con "atrás" desde Shopify, el botón tiene que estar disponible de nuevo.
  useEffect(() => {
    const alVolver = () => setYendo(false);
    window.addEventListener('pageshow', alVolver);
    return () => window.removeEventListener('pageshow', alVolver);
  }, []);
  const entrar = async () => {
    setError(null);
    setYendo(true);
    try { await iniciarLogin('', volver); } catch { setYendo(false); setError('No pudimos abrir el ingreso. Probá de nuevo.'); }
  };
  return (
    <div className="max-w-md mx-auto bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-black text-slate-800">{titulo}</h1>
        <p className="text-sm text-slate-600 mt-1">{texto} Entrás con tu mail y un código que te mandamos, sin contraseña. Si es tu primera vez, la cuenta se crea sola.</p>
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-red-600">{error}</p>}
      <button onClick={entrar} disabled={yendo || !cuentasDisponibles}
        className="w-full flex items-center justify-center gap-2 bg-[#1B4F8C] hover:bg-[#163f70] disabled:opacity-60 text-white font-black rounded-xl py-3">
        <Mail className="w-4 h-4" />{yendo ? 'Abriendo…' : 'Ingresar con mi mail'}
      </button>
      {!cuentasDisponibles && <p className="text-xs text-slate-500">El ingreso no está disponible en este momento.</p>}
    </div>
  );
}

const fechaCorta = (iso: string) => new Date(iso).toLocaleString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

/** Recorrido del pedido: en fila en pantallas grandes, en columna en el celular. */
function Pasos({ pasos }: { pasos: Paso[] }) {
  const actual = pasos.findIndex(p => !p.hecho);
  return (
    <ol className="mt-4 flex flex-col sm:flex-row">
      {pasos.map((p, i) => (
        <li key={p.titulo} aria-current={i === actual ? 'step' : undefined} className="relative flex sm:flex-col gap-3 sm:gap-2 flex-1 pb-4 last:pb-0 sm:pb-0 sm:pr-2">
          {i < pasos.length - 1 && (
            <span aria-hidden className={`absolute left-[11px] top-6 bottom-0 w-0.5 sm:left-6 sm:right-0 sm:top-[11px] sm:bottom-auto sm:w-auto sm:h-0.5 ${pasos[i + 1].hecho ? 'bg-emerald-600' : 'bg-slate-200'}`} />
          )}
          <span className={`relative w-6 h-6 rounded-full shrink-0 flex items-center justify-center border-2 ${p.hecho ? 'bg-emerald-600 border-emerald-600 text-white' : i === actual ? 'bg-white border-[#1B4F8C]' : 'bg-white border-slate-200'}`}>
            {p.hecho ? <Check className="w-3.5 h-3.5" strokeWidth={3} /> : i === actual && <span className="w-2 h-2 rounded-full bg-[#1B4F8C]" />}
          </span>
          <span className="text-sm leading-tight pt-0.5 sm:pt-0">
            <span className={`block font-bold ${p.hecho || i === actual ? 'text-slate-800' : 'text-slate-500'}`}>{p.titulo}</span>
            <span className="block text-xs text-slate-500 mt-0.5">{p.hecho ? p.fecha && fechaCorta(p.fecha) : 'Pendiente'}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function Tarjeta({ c, destacada }: { c: Compra; destacada: boolean }) {
  const li = useRef<HTMLLIElement>(null);
  useEffect(() => { if (destacada) li.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, [destacada]);
  // Pedido en curso: a la vista. Terminado: adentro de "Ver detalle".
  const recorrido = (
    <>
      {c.pasos.length > 0 && <Pasos pasos={c.pasos} />}
      {c.seguimiento?.map(s => (
        <p key={s.numero} className="mt-2 text-sm text-slate-600">Seguimiento: {s.url
          ? <a href={s.url} target="_blank" rel="noreferrer" className="font-bold text-[#1B4F8C] underline">{s.numero}</a>
          : <strong>{s.numero}</strong>}</p>
      ))}
    </>
  );
  return (
    <li ref={li} className={`bg-white rounded-2xl border p-4 sm:p-5 ${destacada ? 'border-[#1B4F8C] ring-2 ring-[#1B4F8C]/20' : 'border-slate-200'}`}>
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
      {!c.terminado && recorrido}
      {c.instrucciones && <p className="mt-3 rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-slate-700 whitespace-pre-line">{c.instrucciones}</p>}
      {c.comprobante && <Comprobante compra={c} />}
      {c.solicitudes?.map(s => <p key={s} className="mt-3 rounded-xl bg-blue-50 border border-blue-100 p-3 text-sm text-slate-700">Recibimos tu solicitud <strong>{s}</strong></p>)}
      {c.numero && <p className="mt-3"><Link to={paths.ayuda(c.numero)} className="text-sm font-bold text-[#1B4F8C] underline">Necesito ayuda con esta compra</Link></p>}
      <details className="group mt-3 border-t border-slate-100 pt-3">
        <summary className="cursor-pointer list-none flex items-center gap-1 text-sm font-bold text-[#1B4F8C]">
          Ver detalle<ChevronDown className="w-4 h-4 transition-transform group-open:rotate-180" />
        </summary>
        {c.terminado && recorrido}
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
  const { state, hash } = useLocation();
  const desde = state as { favorito?: boolean; volver?: string } | null;
  const { cuenta, estado, vencida } = useCompras();
  const aviso = vencida ? 'Tu sesión venció. Ingresá de nuevo.' : null;

  if (estado === 'sin-sesion') return (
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
          <button onClick={() => { void actualizarCompras(); }} disabled={estado === 'cargando'} className="flex items-center gap-1.5 hover:text-[#1B4F8C] disabled:opacity-50"><RefreshCw className="w-4 h-4" />Actualizar</button>
          <button onClick={() => cerrarSesion()} className="flex items-center gap-1.5 hover:text-[#1B4F8C]"><LogOut className="w-4 h-4" />Salir</button>
        </div>
      </div>
      {estado === 'error' ? (
        <p role="alert" className="text-slate-700">No pudimos cargar tus compras. Tocá “Actualizar” para probar de nuevo.</p>
      ) : !cuenta ? <p className="text-slate-600 font-semibold">Cargando tus compras…</p>
        : cuenta.compras.length ? <ul className="space-y-4">{cuenta.compras.map(c => <Tarjeta key={c.id} c={c} destacada={hash === `#${c.id}`} />)}</ul>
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
