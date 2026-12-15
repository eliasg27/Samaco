// Checkout propio: /pagar (datos, sucursal de retiro y resumen) → con tarjeta, ventana de pago de Mobbex (cuotas y
// total final); con transferencia/efectivo, pedido pendiente de pago → /pagar/resultado.
import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import type { CartItem } from '../types';
import { SUCURSALES } from '../lib/sucursales';
import { FACTURACION_VACIA, formatoCuit, PROVINCIAS, validarFacturacion, type DatosFacturacion } from '../lib/facturacion';

const fmt = (n: number) => '$' + n.toLocaleString('es-AR');
const campo = 'w-full bg-white border-2 border-slate-200 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-[#1B4F8C]';

function facturacionGuardada(): DatosFacturacion {
  try { return { ...FACTURACION_VACIA, ...JSON.parse(localStorage.getItem('samaco_facturacion') ?? '{}') }; } catch { return FACTURACION_VACIA; }
}

export function PagarView({ items }: { items: CartItem[] }) {
  const [cliente, setCliente] = useState({ nombre: '', apellido: '', email: '', telefono: '' });
  const [fact, setFact] = useState<DatosFacturacion>(facturacionGuardada);
  const [sucursal, setSucursal] = useState('');
  // Mismo intento = mismo pedido: si la red falla y se reenvía, el servidor no lo duplica. Cambia si cambia el carrito.
  const intento = useMemo(() => crypto.randomUUID(), [items]);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const transferencia = new URLSearchParams(window.location.search).get('medio') === 'transferencia';
  const subtotal = useMemo(() => items.reduce((a, i) => a + (transferencia ? i.product.cashPrice : i.product.price) * i.quantity, 0), [items, transferencia]);
  const errFact = validarFacturacion(fact);

  const pagar = async () => {
    setError(null);
    if (!cliente.nombre.trim() || !cliente.apellido.trim() || !/^\S+@\S+\.\S+$/.test(cliente.email) || cliente.telefono.replace(/\D/g, '').length < 8) {
      return setError('Completá nombre, apellido, email y teléfono.');
    }
    if (!sucursal) return setError('Elegí en qué sucursal retirás.');
    if (Object.keys(errFact).length) return setError(Object.values(errFact)[0] ?? 'Revisá los datos de facturación.');
    setEnviando(true);
    try {
      const res = await fetch('/api/checkout/crear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          medio: transferencia ? 'transferencia' : 'tarjeta',
          lineas: items.map(i => ({ variantId: i.product.variantId, cantidad: i.quantity })),
          cliente, facturacion: fact, sucursal, intento,
        }),
      });
      const json = await res.json() as { ok: boolean; url?: string; pedido?: string; total?: number; sucursal?: string; instrucciones?: string; error?: string };
      if (!json.ok || !(json.url || json.pedido)) throw new Error(json.error ?? 'No pudimos iniciar el pago.');
      localStorage.setItem('samaco_facturacion', JSON.stringify(fact));
      if (json.pedido) {
        // Transferencia o efectivo: el pedido ya está creado, queda pendiente de pago.
        sessionStorage.setItem('samaco_transferencia', JSON.stringify({ pedido: json.pedido, total: json.total, sucursal: json.sucursal, instrucciones: json.instrucciones }));
        window.location.href = '/pagar/resultado?transferencia=1';
      } else window.location.href = json.url!;
    } catch (e) {
      setError((e as Error).message);
      setEnviando(false);
    }
  };

  const set = (k: keyof typeof cliente) => (e: React.ChangeEvent<HTMLInputElement>) => setCliente({ ...cliente, [k]: e.target.value });

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="container mx-auto px-4 max-w-2xl py-10">
      <h1 className="text-2xl font-black text-slate-800 mb-1">{transferencia ? 'Pagar con transferencia o efectivo' : 'Pagar con tarjeta'}</h1>
      <p className="text-sm text-slate-500 mb-6">{transferencia ? '15% OFF. Confirmás el pedido y te pasamos los datos para pagar.' : 'En el próximo paso elegís tarjeta y cuotas, y ves el total final antes de confirmar.'}</p>

      {items.length === 0 ? (
        <p className="text-slate-600">Tu carrito está vacío.</p>
      ) : (
        <div className="space-y-6">
          <section className="bg-slate-50 rounded-2xl p-4 space-y-1 text-sm">
            {items.map(i => (
              <div key={i.product.id} className="flex justify-between gap-3">
                <span className="text-slate-700">{i.product.name} <span className="text-slate-400">×{i.quantity}</span></span>
                <span className="font-bold shrink-0">{fmt((transferencia ? i.product.cashPrice : i.product.price) * i.quantity)}</span>
              </div>
            ))}
            <div className="flex justify-between border-t border-slate-200 pt-2 mt-2 font-black"><span>{transferencia ? 'Total con 15% OFF' : 'Precio de lista'}</span><span>{fmt(subtotal)}</span></div>
            <p className="text-[11px] text-slate-500">Retiro en sucursal. Los descuentos o cuotas se ven en el paso de pago.</p>
          </section>

          <section className="grid grid-cols-2 gap-3">
            <input className={campo} placeholder="Nombre" autoComplete="given-name" value={cliente.nombre} onChange={set('nombre')} />
            <input className={campo} placeholder="Apellido" autoComplete="family-name" value={cliente.apellido} onChange={set('apellido')} />
            <input className={`${campo} col-span-2`} type="email" placeholder="Email" autoComplete="email" value={cliente.email} onChange={set('email')} />
            <input className={`${campo} col-span-2`} type="tel" placeholder="Teléfono" autoComplete="tel" value={cliente.telefono} onChange={set('telefono')} />
          </section>

          <section className="space-y-2">
            <h2 id="retiro" className="text-sm font-black text-slate-800">¿En qué sucursal retirás?</h2>
            <div className="grid gap-2" role="radiogroup" aria-labelledby="retiro">
              {SUCURSALES.map(s => (
                <label key={s.id} className={`flex items-start gap-3 rounded-xl border-2 px-3 py-2.5 cursor-pointer focus-within:ring-2 focus-within:ring-[#1B4F8C]/40 ${sucursal === s.id ? 'border-[#1B4F8C] bg-blue-50/50' : 'border-slate-200 bg-white'}`}>
                  <input type="radio" name="sucursal" value={s.id} checked={sucursal === s.id} onChange={() => setSucursal(s.id)} className="mt-1 accent-[#1B4F8C]" />
                  <span>
                    <span className="block text-sm font-black text-slate-800">{s.name}</span>
                    <span className="block text-xs text-slate-500">{s.address}</span>
                    <span className="block text-xs text-slate-500">{s.hours}</span>
                  </span>
                </label>
              ))}
            </div>
          </section>

          <section className="space-y-3">
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tipo de factura">
              {([['consumidor', 'Consumidor final'], ['a', 'Factura A']] as const).map(([tipo, label]) => (
                <button key={tipo} type="button" role="radio" aria-checked={fact.tipo === tipo} onClick={() => setFact({ ...fact, tipo })}
                  className={`py-2 rounded-xl border-2 text-xs font-black ${fact.tipo === tipo ? 'border-[#1B4F8C] bg-[#1B4F8C] text-white' : 'border-slate-200 text-slate-600'}`}>{label}</button>
              ))}
            </div>
            {fact.tipo === 'consumidor' ? (
              <input className={campo} inputMode="numeric" placeholder="DNI (sin puntos)" value={fact.dni}
                onChange={e => setFact({ ...fact, dni: e.target.value.replace(/\D/g, '').slice(0, 8) })} />
            ) : (
              <>
                <input className={campo} inputMode="numeric" placeholder="CUIT" value={formatoCuit(fact.cuit)}
                  onChange={e => setFact({ ...fact, cuit: e.target.value.replace(/\D/g, '').slice(0, 11) })} />
                <input className={campo} placeholder="Razón social" value={fact.razonSocial} onChange={e => setFact({ ...fact, razonSocial: e.target.value.slice(0, 120) })} />
                <input className={campo} placeholder="Domicilio fiscal (calle y número)" value={fact.domicilio} onChange={e => setFact({ ...fact, domicilio: e.target.value.slice(0, 120) })} />
                <div className="grid grid-cols-[1fr_96px] gap-2">
                  <input className={campo} placeholder="Localidad" value={fact.localidad} onChange={e => setFact({ ...fact, localidad: e.target.value.slice(0, 80) })} />
                  <input className={campo} placeholder="C. P." value={fact.codigoPostal} onChange={e => setFact({ ...fact, codigoPostal: e.target.value.slice(0, 8) })} />
                </div>
                <select className={campo} value={fact.provincia} onChange={e => setFact({ ...fact, provincia: e.target.value })}>
                  {PROVINCIAS.map(p => <option key={p}>{p}</option>)}
                </select>
              </>
            )}
          </section>

          {error && <p role="alert" className="text-sm text-red-600 font-semibold">{error}</p>}
          <button onClick={pagar} disabled={enviando}
            className="w-full py-3.5 bg-[#E8593C] hover:bg-[#d14a2f] disabled:bg-slate-300 text-white font-black rounded-2xl transition-colors">
            {enviando ? 'Procesando…' : transferencia ? 'Confirmar pedido' : 'Continuar al pago'}
          </button>
        </div>
      )}
    </motion.div>
  );
}

/** Vuelta de Mobbex: confirma el pago y crea el pedido (si el webhook todavía no llegó). */
export function ResultadoView({ onPagado }: { onPagado: () => void }) {
  const [r, setR] = useState<{ estado: string; pedido?: string; total?: number; cuotas?: string; sucursal?: string } | 'error' | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('transferencia')) {
      try {
        const t = JSON.parse(sessionStorage.getItem('samaco_transferencia') ?? 'null');
        if (!t?.pedido) throw new Error();
        onPagado();
        setR({ estado: 'transferencia', pedido: t.pedido, total: t.total, sucursal: t.sucursal, cuotas: t.instrucciones ?? '' });
      } catch { setR('error'); }
      return;
    }
    const p = q.get('p');
    if (!p) { setR('error'); return; }
    let intentos = 0;
    const consultar = async () => {
      try {
        const res = await fetch(`/api/checkout/webhook?p=${encodeURIComponent(p)}`);
        const json = await res.json();
        if (!json.ok) throw new Error();
        if ((json.estado === 'pendiente' || json.estado === 'procesando') && ++intentos < 6) return void setTimeout(consultar, 2500);
        if (json.estado === 'creado' || json.estado === 'existente') onPagado();
        setR(json);
      } catch { setR('error'); }
    };
    consultar();
  }, []);

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="container mx-auto px-4 max-w-xl py-16 text-center">
      {r === null ? <p className="text-slate-600 font-semibold">Confirmando tu pago…</p>
        : r === 'error' ? <p className="text-slate-700">No pudimos confirmar el pago. Si te lo debitaron, escribinos y lo resolvemos.</p>
        : r.estado === 'transferencia' ? (
          <>
            <h1 className="text-2xl font-black text-slate-800 mb-2">¡Pedido {r.pedido} confirmado!</h1>
            <p className="text-slate-600">Total a pagar: <strong>{fmt(r.total ?? 0)}</strong> (con 15% OFF)</p>
            {r.sucursal && <p className="text-slate-600">Retirás en <strong>{r.sucursal}</strong></p>}
            <p className="text-sm text-slate-600 mt-4 whitespace-pre-line">{r.cuotas || 'Te enviamos por mail los datos para transferir. Cuando acreditemos el pago, preparamos tu pedido para retirar.'}</p>
          </>
        )
        : r.estado === 'creado' || r.estado === 'existente' ? (
          <>
            <h1 className="text-2xl font-black text-slate-800 mb-2">¡Pago aprobado!</h1>
            <p className="text-slate-600">Pedido {r.pedido} · {r.cuotas} · Total cobrado {fmt(r.total ?? 0)}</p>
            {r.sucursal && <p className="text-slate-600">Retirás en <strong>{r.sucursal}</strong></p>}
            <p className="text-sm text-slate-500 mt-2">Te enviamos el comprobante por mail.</p>
          </>
        ) : r.estado === 'procesando' ? <p className="text-slate-700">Tu pago está aprobado. Estamos registrando el pedido: te llega el comprobante por mail en unos minutos.</p>
        : r.estado === 'rechazado' ? <p className="text-slate-700">El pago fue rechazado. Volvé al carrito y probá con otra tarjeta.</p>
        : <p className="text-slate-700">Todavía no vemos el pago acreditado. Si ya lo hiciste, se actualiza en unos minutos.</p>}
    </motion.div>
  );
}
