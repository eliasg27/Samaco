// Carga del comprobante de transferencia desde "Mis compras" (foto o PDF).
import { useRef, useState } from 'react';
import { CheckCircle2, Upload } from 'lucide-react';
import { api } from '../lib/sesion';
import { actualizarCompras } from './compras';
import type { Compra } from './types';

const MAX_BYTES = 4_000_000;

/** Achica las fotos del celular (suelen pesar más que el máximo). Los PDF van como están. */
async function preparar(archivo: File): Promise<Blob> {
  if (archivo.type === 'application/pdf') {
    if (archivo.size > MAX_BYTES) throw new Error('El PDF pesa más de 4 MB. Probá con una foto o una captura.');
    return archivo;
  }
  const img = await createImageBitmap(archivo).catch(() => { throw new Error('No pudimos abrir ese archivo. Subí una foto (JPG o PNG) o un PDF.'); });
  const escala = Math.min(1, 2000 / Math.max(img.width, img.height));
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(img.width * escala);
  lienzo.height = Math.round(img.height * escala);
  const ctx = lienzo.getContext('2d')!;
  ctx.fillStyle = '#fff'; // Las capturas PNG con transparencia quedarían negras en JPG.
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height);
  const jpg = await new Promise<Blob | null>(r => lienzo.toBlob(r, 'image/jpeg', 0.85));
  if (!jpg) throw new Error('No pudimos preparar la foto. Probá con otra.');
  return jpg;
}

export function Comprobante({ compra }: { compra: Compra }) {
  const input = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enviado = compra.comprobante === 'enviado';

  const subir = async (archivo: File) => {
    setError(null);
    setSubiendo(true);
    try {
      const body = await preparar(archivo);
      const r = await api<{ ok?: boolean; error?: string }>(`/api/cuenta/pedidos?comprobante=${compra.id}`, {
        method: 'POST', body, headers: { 'Content-Type': 'application/octet-stream' },
      });
      if (r.status === 401) throw new Error('Tu sesión venció. Ingresá de nuevo para subirlo.');
      if (!r.body.ok) throw new Error(r.body.error ?? 'No pudimos subir el comprobante. Probá de nuevo.');
      await actualizarCompras();
    } catch (e) {
      setError(e instanceof TypeError ? 'No pudimos conectarnos. Probá de nuevo.' : (e as Error).message);
    } finally { setSubiendo(false); }
  };

  return (
    <div className="mt-3">
      {enviado && <p className="flex items-center gap-1.5 text-sm font-bold text-emerald-700 mb-2"><CheckCircle2 className="w-4 h-4 shrink-0" />Recibimos tu comprobante</p>}
      <input ref={input} type="file" accept="image/*,application/pdf" className="hidden" aria-label={`Comprobante del pedido ${compra.numero}`}
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void subir(f); }} />
      <button onClick={() => input.current?.click()} disabled={subiendo}
        className={`flex items-center justify-center gap-2 text-sm disabled:opacity-60 ${enviado ? 'font-bold text-[#1B4F8C] underline underline-offset-2' : 'w-full sm:w-auto bg-[#1B4F8C] hover:bg-[#163f70] text-white font-black rounded-xl px-5 py-3'}`}>
        {!enviado && <Upload className="w-4 h-4" />}{subiendo ? 'Subiendo…' : enviado ? 'Subir otro' : 'Subir comprobante'}
      </button>
      {!enviado && !error && <p className="text-xs text-slate-500 mt-1.5">Foto, captura o PDF de la transferencia.</p>}
      {error && <p role="alert" className="text-sm font-semibold text-red-600 mt-2">{error}</p>}
    </div>
  );
}
