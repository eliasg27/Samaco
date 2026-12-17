// Ficha de producto: elegir color y medida entre los productos de la misma familia (lib/familia.ts).
import { useNavigate } from 'react-router';
import { alElegirColor, alElegirMedida, coloresDe, medidasDe } from '../lib/familia';
import { paths } from '../routes';
import { useFamilia } from '../services/hooks';
import type { Product } from '../types';

/** Estado de la navegación al cambiar de opción: la ficha se actualiza en el lugar, sin volver arriba. */
export const CAMBIO_DE_OPCION = { opcion: true };

function Opcion({ texto, destino, elegida }: { key?: string; texto: string; destino?: Product; elegida: boolean }) {
  const navigate = useNavigate();
  const base = 'min-h-11 px-4 py-2 rounded-xl border-2 text-sm font-bold flex flex-col items-center justify-center transition-colors';
  if (!destino) {
    return <span aria-disabled="true" title="No disponible en este color" className={`${base} border-dashed border-slate-200 text-slate-400 line-through cursor-not-allowed`}>{texto}</span>;
  }
  const sinStock = destino.stockStatus === 'out_of_stock';
  const href = paths.producto(destino.handle!);
  return (
    <a href={href} aria-current={elegida || undefined}
      onClick={e => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        // replace: "Atrás" vuelve al catálogo y no recorre cada color que se miró.
        if (!elegida) navigate(href, { replace: true, state: CAMBIO_DE_OPCION });
      }}
      className={`${base} ${elegida ? 'border-[#1B4F8C] bg-[#1B4F8C]/5 text-[#1B4F8C]' : sinStock ? 'border-slate-200 text-slate-500 hover:border-slate-400' : 'border-slate-200 text-slate-700 hover:border-[#1B4F8C]'}`}>
      {texto}
      {sinStock && <span className="text-[10px] font-semibold text-slate-500">Sin stock</span>}
    </a>
  );
}

/** Muchas opciones: desplegable en vez de una fila larga de botones. */
const MAX_BOTONES = 4;

function Desplegable({ titulo, valores, actual, destino }: {
  titulo: string; valores: string[]; actual?: string; destino: (v: string) => Product | undefined;
}) {
  const navigate = useNavigate();
  return (
    <select aria-label={titulo} value={actual ?? ''}
      onChange={e => {
        const p = destino(e.target.value);
        if (p?.handle) navigate(paths.producto(p.handle), { replace: true, state: CAMBIO_DE_OPCION });
      }}
      className="w-full sm:w-auto min-w-64 min-h-11 px-4 py-2 rounded-xl border-2 border-slate-200 bg-white text-sm font-bold text-slate-800 hover:border-[#1B4F8C] focus:border-[#1B4F8C] focus:outline-none cursor-pointer">
      {valores.map(v => {
        const p = destino(v);
        return <option key={v} value={v} disabled={!p}>{v}{!p ? ' (no disponible)' : p.stockStatus === 'out_of_stock' ? ' (sin stock)' : ''}</option>;
      })}
    </select>
  );
}

export function SelectorOpciones({ producto }: { producto: Product }) {
  const { data: familia, loading } = useFamilia(producto.familia);
  const colores = coloresDe(familia);
  const medidas = medidasDe(familia);
  // Mientras carga se guarda el lugar, para que el precio no salte.
  if (loading && !familia.length) return <div className="h-40 mb-6 rounded-2xl bg-slate-50 animate-pulse" aria-hidden />;
  if (familia.length < 2) return null;
  const grupos = [
    { titulo: 'Color', valores: colores, actual: producto.color, destino: (v: string) => alElegirColor(familia, producto, v) },
    { titulo: 'Medida', valores: medidas, actual: producto.medida, destino: (v: string) => alElegirMedida(familia, producto, v) },
  ].filter(g => g.valores.length > 1);
  return (
    <div className="space-y-5 mb-6">
      {grupos.map(g => (
        <div key={g.titulo} role="group" aria-label={g.titulo}>
          <p className="text-sm text-slate-600 mb-2">{g.titulo}: <span className="font-black text-slate-800">{g.actual}</span></p>
          {g.valores.length > MAX_BOTONES ? <Desplegable {...g} /> : (
            <div className="flex flex-wrap gap-2">
              {g.valores.map(v => <Opcion key={v} texto={v} destino={g.destino(v)} elegida={v === g.actual} />)}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
