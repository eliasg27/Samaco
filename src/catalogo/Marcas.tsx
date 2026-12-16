// Navegación por marca: /marcas (todas) y el desplegable "Marcas" del menú. Solo las que tienen productos activos.
import { motion } from 'motion/react';
import { Link } from 'react-router';
import { useLogoMarca } from '../contenido';
import type { Marca } from '../lib/marcas';
import { paths } from '../routes';
import { useMarcas } from '../services/hooks';

const Ficha = ({ marca, chica = false, onClick }: { marca: Marca; chica?: boolean; onClick?: () => void }) => {
  const logo = useLogoMarca(marca.nombre);
  return (
    <Link to={paths.marca(marca.id)} onClick={onClick} title={marca.nombre}
      className={`flex items-center justify-center bg-white border border-slate-100 hover:border-[#1B4F8C] rounded-xl transition-all text-center
        ${chica ? 'h-14 px-3 py-2' : 'h-24 px-5 py-4 shadow-sm hover:shadow-md'}`}>
      {logo
        ? <img src={logo} alt={marca.nombre} loading="lazy" className="max-h-full max-w-full object-contain" />
        : <span className={`font-black text-slate-600 leading-tight ${chica ? 'text-xs' : 'text-base'}`}>{marca.nombre}</span>}
    </Link>
  );
};

const EN_MENU = 10;

/** Contenido del desplegable: las marcas con más productos y el acceso a todas. */
export function MenuMarcas({ onIr }: { onIr: () => void }) {
  const { data: marcas, loading } = useMarcas();
  const principales = [...marcas].sort((a, b) => b.cantidad - a.cantidad).slice(0, EN_MENU);
  return (
    <>
      {loading && <p className="px-3 py-4 text-sm text-slate-400">Cargando marcas…</p>}
      <div className="grid grid-cols-2 gap-2">
        {principales.map(m => <Ficha key={m.id} marca={m} chica onClick={onIr} />)}
      </div>
      <Link to={paths.marcas()} onClick={onIr}
        className="block w-full mt-3 pt-2.5 border-t border-slate-100 px-3 pb-1 text-xs font-bold text-[#1B4F8C] hover:underline text-left">
        Ver todas las marcas →
      </Link>
    </>
  );
}

export default function MarcasView() {
  const { data: marcas, loading, error } = useMarcas();
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="container mx-auto px-4 md:px-8 max-w-7xl py-10">
      <h1 className="text-3xl md:text-4xl font-black text-slate-800 mb-2">Marcas</h1>
      <p className="text-slate-500 mb-8">Elegí una marca para ver sus productos.</p>
      {loading && <p className="text-slate-400">Cargando marcas…</p>}
      {!loading && marcas.length === 0 && <p className="text-slate-500">{error ? 'No pudimos cargar las marcas. Probá de nuevo en un momento.' : 'Todavía no hay marcas para mostrar.'}</p>}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 md:gap-4">
        {marcas.map(m => <Ficha key={m.id} marca={m} />)}
      </div>
    </motion.div>
  );
}
