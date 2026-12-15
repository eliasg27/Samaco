// Venta por caja de cerámicos y porcelanatos: de los m² que necesita el cliente a las cajas que tiene que comprar.
import { useState } from 'react';
import { cajasPara, fmtM2 } from '../lib/caja';
import { useCategories, useProducts } from '../services/hooks';
import type { Product } from '../types';

const fmt = (n: number) => '$' + n.toLocaleString('es-AR');
export const cajas = (n: number) => `${n} ${n === 1 ? 'caja' : 'cajas'}`;

/** Ficha de producto: escribe los m² y se completa la cantidad de cajas. */
export function MetrosACajas({ m2, cantidad, onCantidad }: { m2: number; cantidad: number; onCantidad: (n: number) => void }) {
  const [superficie, setSuperficie] = useState('');
  const [cortes, setCortes] = useState(true);
  const calcular = (texto: string, conCortes: boolean) => {
    const n = Number(texto.replace(',', '.'));
    if (n > 0) onCantidad(Math.min(999, cajasPara(n, m2, conCortes ? 10 : 0)));
  };
  return (
    <div className="border-2 border-slate-200 rounded-2xl p-4 mb-4 space-y-3">
      <label className="flex items-center justify-between gap-3 text-sm font-bold text-slate-800">
        ¿Cuántos m² necesitás?
        <span className="flex items-center gap-2">
          <input inputMode="decimal" value={superficie} placeholder="0"
            onChange={e => { const t = e.target.value.replace(/[^\d.,]/g, '').slice(0, 7); setSuperficie(t); calcular(t, cortes); }}
            className="w-24 border-2 border-slate-200 focus:border-[#1B4F8C] outline-none rounded-xl px-3 py-2 text-right" />m²
        </span>
      </label>
      <label className="flex items-center gap-2 text-sm text-slate-600">
        <input type="checkbox" checked={cortes} onChange={e => { setCortes(e.target.checked); calcular(superficie, e.target.checked); }} className="w-4 h-4 accent-[#1B4F8C]" />
        Sumar 10% por cortes y roturas
      </label>
      <p aria-live="polite" className="text-sm text-slate-700 border-t border-slate-100 pt-3">
        Llevás <strong>{cajas(cantidad)}</strong>, que cubren <strong>{fmtM2(cantidad * m2)}</strong>. Se vende por caja cerrada de {fmtM2(m2)}.
      </p>
    </div>
  );
}

/** Los productos que se venden por caja, de la categoría de pisos y revestimientos. */
export function usePisos() {
  const { data: categorias } = useCategories();
  const categoria = categorias.find(c => /revest|piso|cer[aá]m|porcel/i.test(c.name))?.name;
  const { data, loading } = useProducts({ category: categoria ?? '-', agrupar: false });
  return { categoria, loading, pisos: data.filter(p => p.m2PorCaja && p.stockStatus !== 'out_of_stock') };
}

/** Calculadora, pestaña Pisos: elige un producto real y ve cajas y total. */
export function ResultadoPisos({ superficie, desperdicio, pisos, onAgregar }: {
  superficie: number; desperdicio: number; pisos: Product[]; onAgregar: (p: Product, cantidad: number) => void;
}) {
  const [id, setId] = useState('');
  const p = pisos.find(x => x.id === id) ?? pisos[0];
  const n = p ? cajasPara(superficie, p.m2PorCaja!, desperdicio) : 0;
  const filas: [string, string][] = p ? [
    [`Cajas de ${fmtM2(p.m2PorCaja!)}`, cajas(n)],
    ['Superficie que cubren', fmtM2(n * p.m2PorCaja!)],
    ['Precio de lista', fmt(p.price * n)],
    ['Con transferencia (−15%)', fmt(p.cashPrice * n)],
  ] : [];
  return (
    <>
      <div className="flex justify-between items-center p-3 rounded-xl bg-white/10">
        <span className="text-sm">Superficie con {desperdicio}% de desperdicio</span>
        <span className="font-black text-lg whitespace-nowrap">{fmtM2(superficie * (1 + desperdicio / 100))}</span>
      </div>
      {p && <>
        <label className="block text-sm">
          <span className="block mb-1.5">Elegí el piso</span>
          <select value={p.id} onChange={e => setId(e.target.value)} className="w-full bg-white text-slate-800 rounded-xl px-3 py-3 text-sm font-semibold">
            {pisos.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        {filas.map(([etiqueta, valor], i) => (
          <div key={etiqueta} className={`flex justify-between items-center gap-3 p-3 rounded-xl ${i ? 'bg-white/10' : 'bg-white/20'}`}>
            <span className="text-sm">{etiqueta}</span><span className={`font-black whitespace-nowrap ${i ? 'text-lg' : 'text-2xl'}`}>{valor}</span>
          </div>
        ))}
        <button onClick={() => onAgregar(p, n)} className="w-full py-3.5 bg-white text-[#1B4F8C] hover:bg-blue-50 font-black rounded-xl text-sm">
          Agregar {cajas(n)} al carrito
        </button>
      </>}
    </>
  );
}
