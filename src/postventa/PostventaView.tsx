// /ayuda — cambios, devoluciones, garantía y pedido de ayuda (?pedido=1026 lo completa).
// /arrepentimiento — BOTÓN DE ARREPENTIMIENTO: sin ingresar ni más trámites, y con el código en el momento.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { motion } from 'motion/react';
import { CheckCircle2, ChevronDown, Phone } from 'lucide-react';
import { waLink } from '../contacto';
import { useCompras, actualizarCompras } from '../cuenta/compras';
import { paths } from '../routes';
import { ARREPENTIMIENTO, POLITICA } from './textos';
import { errorSolicitud, TIPOS, type TipoSolicitud } from './tipos';

const CAMPO = 'mt-1 w-full border-2 border-slate-200 focus:border-[#1B4F8C] rounded-xl px-3 py-2.5 text-base sm:text-sm text-slate-800 bg-white outline-none';

function Formulario({ arrepentimiento }: { arrepentimiento: boolean }) {
  const [query] = useSearchParams();
  const { cuenta } = useCompras();
  const [tipo, setTipo] = useState<TipoSolicitud | ''>(arrepentimiento ? 'arrepentimiento' : '');
  const [nombre, setNombre] = useState('');
  const [contacto, setContacto] = useState('');
  const [pedido, setPedido] = useState((query.get('pedido') ?? '').replace(/\D/g, '').slice(0, 12));
  const [mensaje, setMensaje] = useState('');
  const [web, setWeb] = useState('');
  const [intento] = useState(() => crypto.randomUUID());
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codigo, setCodigo] = useState<string | null>(null);
  const listo = useRef<HTMLDivElement>(null);

  // Con la sesión abierta no hace falta volver a escribir los datos.
  useEffect(() => {
    if (!cuenta) return;
    setNombre(n => n || `${cuenta.nombre} ${cuenta.apellido}`.trim());
    setContacto(c => c || cuenta.email);
  }, [cuenta]);
  useEffect(() => { if (codigo) { listo.current?.scrollIntoView({ block: 'center' }); listo.current?.focus(); } }, [codigo]);

  const mandar = async (e: FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    const datos = { tipo: tipo as TipoSolicitud, nombre, contacto, pedido, mensaje };
    const falta = tipo ? errorSolicitud(datos) : 'Elegí el motivo.';
    setError(falta);
    if (falta) return;
    setEnviando(true);
    try {
      const r = await fetch('/api/cuenta/pedidos?solicitud', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...datos, intento, web }) });
      const j = await r.json() as { ok: boolean; codigo?: string; error?: string };
      if (j.ok && j.codigo) { setCodigo(j.codigo); void actualizarCompras(); }
      else setError(j.error ?? 'No pudimos registrar tu solicitud. Probá de nuevo.');
    } catch { setError('No pudimos conectarnos. Probá de nuevo o escribinos por WhatsApp.'); }
    finally { setEnviando(false); }
  };

  if (codigo) return (
    <div ref={listo} tabIndex={-1} role="status" className="bg-white rounded-2xl border border-emerald-200 p-6 text-center outline-none">
      <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
      <h2 className="mt-3 text-xl font-black text-slate-800">Recibimos tu solicitud</h2>
      <p className="mt-3 text-sm text-slate-600">Tu código es</p>
      <p className="text-2xl font-black text-[#1B4F8C] tracking-wide select-all">{codigo}</p>
      <p className="mt-3 text-sm text-slate-600">Guardalo o sacale una captura. Te contactamos a {contacto.trim()} para seguir.</p>
      <a id="wa-postventa" href={waLink(`Hola, hice una solicitud en la web. Código ${codigo}${pedido ? `, pedido #${pedido}` : ''}: ${TIPOS[tipo as TipoSolicitud]}.`)} target="_blank" rel="noreferrer"
        className="mt-5 inline-flex items-center gap-2 bg-[#1a7f43] hover:bg-[#15683a] text-white text-sm font-bold px-5 py-3 rounded-xl transition-colors">
        <Phone className="w-4 h-4" />Seguir por WhatsApp
      </a>
    </div>
  );

  return (
    <form onSubmit={mandar} noValidate className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
      {!arrepentimiento && (
        <label className="block text-sm font-bold text-slate-700">¿Qué necesitás?
          <select value={tipo} onChange={e => setTipo(e.target.value as TipoSolicitud)} className={CAMPO}>
            <option value="" disabled>Elegí una opción</option>
            {Object.entries(TIPOS).map(([id, t]) => <option key={id} value={id}>{t}</option>)}
          </select>
        </label>
      )}
      <div className="grid sm:grid-cols-2 gap-4">
        <label className="block text-sm font-bold text-slate-700">Nombre y apellido
          <input value={nombre} onChange={e => setNombre(e.target.value)} autoComplete="name" maxLength={100} className={CAMPO} />
        </label>
        <label className="block text-sm font-bold text-slate-700">Número de pedido <span className="font-normal text-slate-500">(si lo tenés)</span>
          <input value={pedido} onChange={e => setPedido(e.target.value)} inputMode="numeric" placeholder="Ej.: 1026" maxLength={30} className={CAMPO} />
        </label>
      </div>
      <label className="block text-sm font-bold text-slate-700">Email o teléfono de la compra
        <input value={contacto} onChange={e => setContacto(e.target.value)} autoComplete="email" maxLength={120} className={CAMPO} />
      </label>
      <label className="block text-sm font-bold text-slate-700">{arrepentimiento ? <>Comentario <span className="font-normal text-slate-500">(opcional)</span></> : 'Contanos qué pasó'}
        <textarea value={mensaje} onChange={e => setMensaje(e.target.value)} rows={4} maxLength={2000} className={CAMPO} />
      </label>
      {/* Trampa para bots: nadie la ve ni llega con el teclado. */}
      <input value={web} onChange={e => setWeb(e.target.value)} name="web" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] w-px h-px" />
      {error && <p role="alert" className="text-sm font-semibold text-red-600">{error}</p>}
      <button disabled={enviando} className="w-full bg-[#1B4F8C] hover:bg-[#163f70] disabled:opacity-60 text-white font-black rounded-xl py-3.5 transition-colors">
        {enviando ? 'Enviando…' : arrepentimiento ? 'Arrepentirme de la compra' : 'Enviar solicitud'}
      </button>
    </form>
  );
}

const Lista = ({ items }: { items: string[] }) => (
  <ul className="space-y-2 text-sm text-slate-600 leading-relaxed list-disc pl-5">{items.map(t => <li key={t}>{t}</li>)}</ul>
);

export function PostventaView({ arrepentimiento = false }: { arrepentimiento?: boolean }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="container mx-auto px-4 max-w-3xl py-10">
      <h1 className="text-2xl sm:text-3xl font-black text-slate-800">{arrepentimiento ? 'Botón de arrepentimiento' : 'Ayuda con tu compra'}</h1>
      <p className="text-slate-600 mt-2 mb-6">{arrepentimiento
        ? 'Completá tus datos y te damos un código en el momento. No hace falta tener cuenta.'
        : 'Cambios, devoluciones, garantía o cualquier problema con un pedido. Te damos un código para seguirlo.'}</p>
      <Formulario arrepentimiento={arrepentimiento} />
      {arrepentimiento ? (
        <section className="mt-8">
          <h2 className="font-black text-slate-800 mb-3">Cómo funciona</h2>
          <Lista items={ARREPENTIMIENTO} />
          <p className="mt-5 text-sm text-slate-600">¿Es por otro motivo? <Link to={paths.ayuda()} className="font-bold text-[#1B4F8C] underline">Pedí ayuda con tu compra</Link></p>
        </section>
      ) : (
        <section className="mt-8">
          <h2 className="font-black text-slate-800 mb-3">Cambios, devoluciones y garantía</h2>
          <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
            {POLITICA.map(p => (
              <details key={p.titulo} className="group px-5">
                <summary className="cursor-pointer list-none flex items-center justify-between gap-3 py-4 text-sm font-bold text-slate-800">
                  {p.titulo}<ChevronDown className="w-4 h-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
                </summary>
                <div className="pb-5"><Lista items={p.texto} /></div>
              </details>
            ))}
          </div>
        </section>
      )}
    </motion.div>
  );
}
