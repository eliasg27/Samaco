// Campanita del header: cada cambio de estado de las compras del cliente.
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Bell } from 'lucide-react';
import { marcarVistas, novedadesDe, useActualizacionDeCompras, useCompras } from './compras';

function hace(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (min < 1) return 'Recién';
  if (min < 60) return `Hace ${min} min`;
  if (min < 24 * 60) return `Hace ${Math.floor(min / 60)} h`;
  return new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' });
}

export function Campanita({ verCompra }: { verCompra: (id: string) => void }) {
  useActualizacionDeCompras();
  const novedades = novedadesDe(useCompras());
  const sinVer = novedades.filter(n => n.nueva).length;
  const [abierta, setAbierta] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  // Las que eran nuevas al abrir siguen marcadas mientras el panel está abierto.
  const [nuevasAlAbrir, setNuevasAlAbrir] = useState<string[]>([]);

  useEffect(() => {
    if (!abierta) return;
    const afuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierta(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierta(false); };
    document.addEventListener('pointerdown', afuera);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', afuera); document.removeEventListener('keydown', escape); };
  }, [abierta]);

  const alternar = () => {
    if (!abierta) {
      setNuevasAlAbrir(novedades.filter(n => n.nueva).map(n => n.clave));
      marcarVistas(novedades.map(n => n.clave));
    }
    setAbierta(!abierta);
  };

  return (
    <div ref={caja} className="sm:relative">
      <button onClick={alternar} aria-expanded={abierta} aria-label={sinVer ? `Notificaciones (${sinVer} sin ver)` : 'Notificaciones'}
        className="p-2 sm:p-2.5 hover:bg-slate-50 rounded-xl transition-colors relative text-slate-600 block">
        <Bell className="w-5 h-5" />
        {sinVer > 0 && <span className="absolute -top-0.5 -right-0.5 bg-[#E8593C] text-white text-[9px] font-black min-w-4 h-4 px-1 rounded-full flex items-center justify-center">{sinVer > 9 ? '9+' : sinVer}</span>}
      </button>
      <AnimatePresence>
        {abierta && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }}
            className="absolute inset-x-3 sm:inset-x-auto sm:right-0 top-full mt-2 sm:w-96 bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden z-50">
            <h2 className="px-4 py-3 font-black text-slate-800 border-b border-slate-100">Notificaciones</h2>
            {novedades.length ? (
              <ul className="max-h-[60vh] overflow-y-auto divide-y divide-slate-100">
                {novedades.map(n => (
                  <li key={n.clave}>
                    <button onClick={() => { setAbierta(false); verCompra(n.compra.id); }}
                      className={`w-full text-left px-4 py-3 flex gap-3 hover:bg-slate-50 ${nuevasAlAbrir.includes(n.clave) || n.nueva ? 'bg-blue-50' : ''}`}>
                      <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${nuevasAlAbrir.includes(n.clave) || n.nueva ? 'bg-[#1B4F8C]' : 'bg-slate-200'}`} />
                      <span className="min-w-0">
                        <span className="block text-sm font-bold text-slate-800">{n.titulo}</span>
                        <span className="block text-sm text-slate-600">{n.detalle}</span>
                        <span className="block text-xs text-slate-500 mt-0.5">{n.compra.numero ? `Pedido ${n.compra.numero} · ` : ''}{hace(n.fecha)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="px-4 py-6 text-sm text-slate-600">Cuando compres, acá te avisamos cada novedad de tu pedido.</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
