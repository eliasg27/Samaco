import type { CSSProperties, ReactNode } from 'react';
import { claveMarca } from '../contenido/opciones';
import { useContenido, type Banner } from '../contenido';
import { LOGOS } from '../financiacion/logos';
import { conVigencia } from '../financiacion/data';
import './banner.css';

/** Logos por nombre: primero los de tarjetas y bancos, después los de marcas. Sin logo, no se muestra. */
function Logos({ nombres = [] }: { nombres?: string[] }) {
  const { marcas } = useContenido();
  const logos = nombres
    .map(n => ({ n, src: LOGOS[n]?.src ?? marcas[claveMarca(n)] }))
    .filter(l => l.src)
    .slice(0, 3);
  if (!logos.length) return null;
  return <div className="bd-logos">{logos.map(l => <span key={l.n}><img src={l.src} alt={l.n} /></span>)}</div>;
}

/**
 * Banner de la home con diseño propio (el campo "Diseño" de Shopify). Las medidas están en
 * banner.css, en una escala que sigue el ancho de la pantalla. `boton` lo arma la home.
 */
export function BannerDiseno({ banner: b, activo, boton }: { banner: Banner; activo: boolean; boton: ReactNode }) {
  // Un solo h1 en la página: el del banner que se está viendo.
  const Titulo = activo ? 'h1' : 'p';
  const productos = b.productos ?? [];
  const bajada = conVigencia(b.bajada, b.vigencia);
  const foto = (i: number, clase: string) => productos[i] && <img className={`bd-prod ${clase}`} src={productos[i].imagen} alt="" />;

  if (b.diseno === 'numero') return (
    <div className="bd bd-numero"><div className="bd-lienzo">
      <Titulo><span className="bd-cifra">{b.promoNumero}</span> <span className="bd-titulo">{b.titulo}</span></Titulo>
      {bajada && <p className="bd-bajada">{bajada}</p>}
      {foto(0, 'p1')}{foto(1, 'p2')}
      <div className="bd-estante"><Logos nombres={b.logos} />{boton}</div>
    </div></div>
  );

  if (b.diseno === 'palabra') return (
    <div className="bd bd-palabra"><div className="bd-lienzo">
      {/* La palabra ocupa todo el ancho: si es más larga que "Grifería", se achica. */}
      <Titulo className="bd-titulo" style={{ '--letras': Math.max(8, b.titulo.length) } as CSSProperties}>{b.titulo}</Titulo>
      {foto(0, 'p1')}{foto(1, 'p2')}{foto(2, 'p3')}
      {b.promoNumero && <p className="bd-sello"><b>{b.promoNumero}</b> <small>{b.promoTexto}</small></p>}
      <div className="bd-pie"><Logos nombres={b.logos} />{boton}</div>
    </div></div>
  );

  if (b.diseno === 'nichos') return (
    <div className="bd bd-nichos"><div className="bd-lienzo">
      <div className="bd-texto">
        <Titulo className="bd-titulo">{b.titulo}</Titulo>
        {b.promoNumero && <p className="bd-bajada"><strong>{b.promoNumero}</strong> {b.promoTexto}</p>}
        <Logos nombres={b.logos} />{boton}
      </div>
      <div className="bd-fila">
        {productos.slice(0, 3).map((p, i) => <div key={i}><img src={p.imagen} alt="" /><b>{p.nombre}</b></div>)}
      </div>
    </div></div>
  );

  const pieza = (i: number) => productos[i] && <i className={`a${i + 1}`} style={{ backgroundImage: `url("${productos[i].imagen}")` }} />;
  return (
    <div className="bd bd-piezas"><div className="bd-lienzo">
      {pieza(0)}
      <Titulo className="bd-titulo">{b.titulo}</Titulo>
      {pieza(1)}{pieza(2)}
      <div className="bd-cta"><Logos nombres={b.logos} />{boton}</div>
      {pieza(3)}
      <p className="bd-cuotas"><b>{b.promoNumero}</b> <span>{b.promoTexto}</span></p>
      {pieza(4)}
    </div></div>
  );
}
