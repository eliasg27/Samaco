// Navegación por marca: /marcas (todas) y el desplegable "Marcas" del menú. Solo las que tienen productos activos.
import { motion } from 'motion/react';
import { Link } from 'react-router';
import { useLogoMarca } from '../contenido';
import type { Marca } from '../lib/marcas';
import { slugify } from '../lib/slug';
import { paths } from '../routes';
import { useMarcas } from '../services/hooks';

/** Las marcas con más productos, de mayor a menor. */
const principales = (marcas: Marca[], cuantas: number) =>
  [...marcas].sort((a, b) => b.cantidad - a.cantidad).slice(0, cuantas);

const Ficha = ({ marca, onClick }: { marca: Marca; onClick?: () => void }) => {
  const logo = useLogoMarca(marca.nombre);
  return (
    <Link to={paths.marca(marca.id)} onClick={onClick} title={marca.nombre}
      className="flex items-center justify-center bg-white border border-slate-100 hover:border-[#1B4F8C] rounded-xl transition-all text-center h-14 px-3 py-2">
      {logo
        ? <img src={logo} alt={marca.nombre} loading="lazy" className="max-h-full max-w-full object-contain" />
        : <span className="font-black text-slate-600 leading-tight text-xs">{marca.nombre}</span>}
    </Link>
  );
};

const EN_MENU = 10;

/** Contenido del desplegable: las marcas con más productos y el acceso a todas. */
export function MenuMarcas({ onIr }: { onIr: () => void }) {
  const { data: marcas, loading } = useMarcas();
  return (
    <>
      {loading && <p className="px-3 py-4 text-sm text-slate-400">Cargando marcas…</p>}
      <div className="grid grid-cols-2 gap-2">
        {principales(marcas, EN_MENU).map(m => <Ficha key={m.id} marca={m} onClick={onIr} />)}
      </div>
      <Link to={paths.marcas()} onClick={onIr}
        className="block w-full mt-3 pt-2.5 border-t border-slate-100 px-3 pb-1 text-xs font-bold text-[#1B4F8C] hover:underline text-left">
        Ver todas las marcas →
      </Link>
    </>
  );
}

const DESTACADAS = 12;

export default function MarcasView() {
  const { data: marcas, loading, error } = useMarcas();
  const letras = new Map<string, Marca[]>();
  for (const m of marcas) {
    const inicial = slugify(m.nombre)[0]?.toUpperCase() ?? '#';
    letras.set(inicial, [...(letras.get(inicial) ?? []), m]);
  }
  // Con pocas marcas entran todas con su logo y la lista repetiría lo mismo.
  const conLista = marcas.length > DESTACADAS;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="container mx-auto px-4 md:px-8 max-w-7xl py-8 md:py-10">
      <h1 className="text-3xl md:text-4xl font-black text-slate-800 mb-1">Marcas</h1>
      <p className="text-slate-500 mb-6">Elegí una marca para ver sus productos.</p>
      {loading && <p className="text-slate-400">Cargando marcas…</p>}
      {!loading && marcas.length === 0 && <p className="text-slate-500">{error ? 'No pudimos cargar las marcas. Probá de nuevo en un momento.' : 'Todavía no hay marcas para mostrar.'}</p>}

      {conLista && <h2 className="text-sm font-black uppercase tracking-widest text-slate-400 mb-3">Destacadas</h2>}
      <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 md:gap-3">
        {principales(marcas, DESTACADAS).map(m => <Ficha key={m.id} marca={m} />)}
      </div>

      {conLista && (
        <section className="mt-9">
          <h2 className="text-sm font-black uppercase tracking-widest text-slate-400 mb-4">Todas las marcas</h2>
          <div className="columns-2 md:columns-4 lg:columns-5 gap-6">
            {[...letras].map(([letra, lista]) => (
              <div key={letra} className="break-inside-avoid mb-5">
                <h3 className="font-black text-[#1B4F8C] border-b border-slate-200 pb-1 mb-1">{letra}</h3>
                <ul>
                  {lista.map(m => (
                    <li key={m.id}>
                      <Link to={paths.marca(m.id)} className="block py-1.5 text-sm text-slate-600 hover:text-[#1B4F8C] hover:underline">{m.nombre}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}
    </motion.div>
  );
}
