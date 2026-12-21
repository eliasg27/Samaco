// /privacidad y /terminos. Textos en ./textos.ts.
import { motion } from 'motion/react';
import { Link } from 'react-router';
import { paths } from '../routes';
import { ACTUALIZADO, PRIVACIDAD, TERMINOS, type Seccion } from './textos';

const Bloque = ({ s }: { s: Seccion }) => (
  <section className="mt-8">
    <h2 className="font-black text-slate-800 text-lg mb-3">{s.titulo}</h2>
    {s.parrafos?.map(p => <p key={p} className="text-sm text-slate-600 leading-relaxed mb-3">{p}</p>)}
    {s.items && <ul className="space-y-2 text-sm text-slate-600 leading-relaxed list-disc pl-5">{s.items.map(t => <li key={t}>{t}</li>)}</ul>}
  </section>
);

export function LegalView({ doc }: { doc: 'privacidad' | 'terminos' }) {
  const privacidad = doc === 'privacidad';
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="container mx-auto px-4 max-w-3xl py-10">
      <h1 className="text-2xl sm:text-3xl font-black text-slate-800">{privacidad ? 'Política de privacidad' : 'Términos y condiciones'}</h1>
      <p className="text-slate-500 text-sm mt-2">Última actualización: {ACTUALIZADO}</p>
      {(privacidad ? PRIVACIDAD : TERMINOS).map(s => <Bloque key={s.titulo} s={s} />)}
      <nav className="mt-10 pt-6 border-t border-slate-200 flex flex-wrap gap-x-6 gap-y-2 text-sm font-bold text-[#1B4F8C]">
        {privacidad
          ? <Link to={paths.terminos()} className="underline">Términos y condiciones</Link>
          : <Link to={paths.privacidad()} className="underline">Política de privacidad</Link>}
        <Link to={paths.ayuda()} className="underline">Cambios, devoluciones y garantía</Link>
        <Link to={paths.arrepentimiento()} className="underline">Botón de arrepentimiento</Link>
        <Link to={paths.financiacion()} className="underline">Financiación y medios de pago</Link>
      </nav>
    </motion.div>
  );
}
