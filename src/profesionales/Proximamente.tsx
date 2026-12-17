import { motion } from 'motion/react';
import { CPS_LOGO } from './ui';

/**
 * Mientras el Círculo no abre, todas sus páginas (/CPS y las de adentro) muestran esto.
 * Para abrirlo: CIRCULO_ABIERTO = true.
 */
export const CIRCULO_ABIERTO = false;

export function CirculoProximamente({ volver }: { volver: () => void }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="bg-[#0d2a4d] text-white min-h-[70vh] flex items-center">
      <div className="container mx-auto px-6 max-w-2xl py-20 text-center">
        <img src={CPS_LOGO.isotipoBlanco.src} width={CPS_LOGO.isotipoBlanco.w} height={CPS_LOGO.isotipoBlanco.h} alt=""
          aria-hidden className="w-20 h-20 mx-auto mb-8" />
        <p className="text-[10px] font-black uppercase tracking-widest text-[#E8593C] mb-3">
          Arquitectos · Ingenieros · Desarrolladores · Constructores
        </p>
        <h1 className="text-3xl md:text-5xl font-black tracking-tight mb-4">Círculo de Profesionales Samaco</h1>
        <p className="inline-block bg-white/10 rounded-full px-5 py-2 text-sm font-black uppercase tracking-widest mb-6">Próximamente</p>
        <p className="text-slate-300 leading-relaxed mb-10">
          Estamos preparando el club para profesionales de la construcción. Muy pronto vas a poder sumarte desde acá.
        </p>
        <button onClick={volver}
          className="bg-white text-[#0d2a4d] hover:bg-slate-100 font-black py-3.5 px-8 rounded-2xl text-sm transition-colors">
          Volver a la tienda
        </button>
      </div>
    </motion.div>
  );
}
