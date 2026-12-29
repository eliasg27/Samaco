// Checkout propio: /pagar (datos, entrega, medio de pago) → con tarjeta se abre la ventana de Mobbex sobre la página
// (tarjeta, cuotas y total final); con transferencia o efectivo se crea el pedido pendiente → /pagar/resultado.
import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { Banknote, CreditCard, Landmark, MapPin, Truck } from 'lucide-react';
import type { CartItem } from '../types';
import { SUCURSALES } from '../lib/sucursales';
import { codigoPostalValido, FACTURACION_VACIA, formatoCuit, PROVINCIAS, validarFacturacion, type DatosFacturacion } from '../lib/facturacion';
import { DEPARTAMENTOS } from '../lib/mendoza';
import { codigoPostalDeMendoza, departamentoPorNombre, DIRECCION_VACIA, ENVIO_SIN_CARGO_DESDE, envioPara, errorDireccion, FUERA_DE_ZONA, KM_SIN_CARGO, PROVINCIA_ENTREGA, type Direccion, type MedioCheckout } from '../lib/entrega';
import { useContenido } from '../contenido';
import { LogosPago } from '../financiacion/logos';
import { simular } from '../financiacion/simulador';
import { fmtM2 } from '../lib/caja';
import { montoCupon, type Cupon } from '../lib/cupon';
import { totalConPlan, type PlanTarjeta } from '../lib/planes';
import { api, cuentasDisponibles, haySesion, iniciarLogin } from '../lib/sesion';
import { abrirMobbex } from './mobbex';
import { guardarCompra, itemMedido, medirEntrega, medirInicioPago, medirMedioPago, medirPedido, visitaAnalytics } from '../lib/medicion';

const fmt = (n: number) => '$' + n.toLocaleString('es-AR');
const campo = 'w-full bg-white border-2 border-slate-200 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-[#1B4F8C]';

function guardado<T extends object>(donde: Storage, clave: string, vacio: T): T {
  try { return { ...vacio, ...JSON.parse(donde.getItem(clave) ?? '{}') }; } catch { return vacio; }
}

const CLIENTE_VACIO = { nombre: '', apellido: '', email: '', telefono: '' };

const Seccion = ({ n, titulo, children }: { n: number; titulo: string; children: ReactNode }) => (
  <section aria-labelledby={`paso-${n}`} className="space-y-3">
    <h2 id={`paso-${n}`} className="flex items-center gap-2 font-black text-slate-800">
      <span className="w-6 h-6 rounded-full bg-[#1B4F8C] text-white text-xs flex items-center justify-center">{n}</span>{titulo}
    </h2>
    {children}
  </section>
);

const Opcion = ({ nombre, valor, elegido, onElegir, deshabilitado, icono, titulo, detalle, derecha, children }: {
  nombre: string; valor: string; elegido: boolean; onElegir: () => void; deshabilitado?: boolean;
  icono?: ReactNode; titulo: string; detalle?: ReactNode; derecha?: ReactNode; children?: ReactNode;
}) => (
  <div className={`rounded-xl border-2 ${elegido ? 'border-[#1B4F8C] bg-blue-50/50' : 'border-slate-200 bg-white'} ${deshabilitado ? 'opacity-50' : ''}`}>
    <label className={`flex items-start gap-3 px-3 py-3 rounded-xl focus-within:ring-2 focus-within:ring-[#1B4F8C]/40 ${deshabilitado ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
      <input type="radio" name={nombre} value={valor} checked={elegido} disabled={deshabilitado} onChange={onElegir} className="mt-1 accent-[#1B4F8C]" />
      {icono && <span className="text-[#1B4F8C] mt-0.5 shrink-0">{icono}</span>}
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-black text-slate-800">{titulo}</span>
        {detalle && <span className="block text-xs text-slate-500">{detalle}</span>}
      </span>
      {derecha && <span className="text-right shrink-0 text-sm font-black text-slate-800">{derecha}</span>}
    </label>
    {elegido && children && <div className="px-3 pb-3">{children}</div>}
  </div>
);

/** Planes de cuotas de cada tarjeta (los mismos de /financiacion). El plan definitivo se elige en la ventana de Mobbex. */
function PlanesTarjeta({ monto }: { monto: number }) {
  const { medios } = useContenido();
  const online = medios.filter(m => m.canal !== 'sucursal')
    .map(m => ({ ...m, planes: m.planes.filter(p => !/transferencia|efectivo/i.test(p.etiqueta)), tarjetas: m.tarjetas.filter(t => !/transferencia|efectivo/i.test(t)) }))
    .filter(m => m.planes.length);
  return (
    <div className="space-y-2 border-t border-blue-100 pt-3">
      <p className="text-xs text-slate-600">Al continuar se abre la ventana segura de Mobbex: cargás la tarjeta, elegís el plan y ves el total final antes de pagar.</p>
      {online.map(m => (
        <details key={m.id} className="bg-white rounded-lg border border-slate-200">
          <summary className="cursor-pointer px-3 py-2 text-xs font-bold text-slate-700">{m.planes.every(p => p.tipo === 'contado') ? 'Débito y crédito en 1 pago' : m.nombre}</summary>
          <div className="px-3 pb-2">
            <LogosPago tarjetas={m.tarjetas} max={5} />
            <ul className="divide-y divide-slate-100 mt-1">
              {m.planes.map(p => {
                const r = simular(p, monto);
                return (
                  <li key={p.etiqueta} className="py-1.5 flex justify-between gap-3 text-xs">
                    <span className="text-slate-600">{p.etiqueta}</span>
                    <span className="text-right"><strong className="block text-slate-800">{r.valor}</strong><span className="text-slate-500">{r.detalle}</span></span>
                  </li>
                );
              })}
            </ul>
          </div>
        </details>
      ))}
    </div>
  );
}

/** Con envío el plan se elige acá: el descuento no se aplica al envío, y Mobbex solo no puede separarlo. */
function ElegirPlan({ productos, envio, planes, falla, elegido, onElegir }: {
  productos: number; envio: number; planes: PlanTarjeta[]; falla: boolean; elegido: string; onElegir: (id: string) => void;
}) {
  return (
    <div className="space-y-2 border-t border-blue-100 pt-3" role="radiogroup" aria-label="Plan de pago">
      <p className="text-xs text-slate-600">Elegí el plan. El descuento es sobre los productos; el envío se paga completo. Después cargás la tarjeta en la ventana segura de Mobbex.</p>
      {falla && <p className="text-xs text-red-600">No pudimos cargar los planes. Recargá la página o elegí otro medio de pago.</p>}
      {!falla && !planes.length && <p className="text-xs text-slate-500">Cargando planes…</p>}
      {planes.map(p => {
        const total = totalConPlan(productos, envio, p.porcentaje);
        return (
          <Opcion key={p.id} nombre="plan" valor={p.id} elegido={elegido === p.id} onElegir={() => onElegir(p.id)} titulo={p.titulo}
            detalle={p.tarjetas.join(', ')}
            derecha={<>{fmt(Math.round(total))}
              {p.cuotas > 1 && <span className="block text-[10px] font-bold text-slate-500">{p.cuotas} × {fmt(Math.round(total / p.cuotas))}</span>}
              {p.porcentaje < 0 && <span className="block text-[10px] text-emerald-700">{-p.porcentaje}% OFF en productos</span>}</>} />
        );
      })}
    </div>
  );
}

function CampoCupon({ cupon, onCambio }: { cupon: Cupon | null; onCambio: (c: Cupon | null) => void }) {
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState('');
  const [buscando, setBuscando] = useState(false);
  const aplicar = async (e: FormEvent) => {
    e.preventDefault();
    if (!codigo.trim() || buscando) return;
    setBuscando(true);
    setError('');
    try {
      const j = await (await fetch(`/api/checkout/crear?cupon=${encodeURIComponent(codigo.trim())}`)).json() as { ok: boolean; cupon?: Cupon; error?: string };
      if (j.ok && j.cupon) { onCambio(j.cupon); setCodigo(''); } else setError(j.error ?? 'No pudimos validar el cupón.');
    } catch { setError('No pudimos validar el cupón. Probá de nuevo.'); }
    setBuscando(false);
  };
  if (cupon) return (
    <div className="flex items-center justify-between gap-2 mt-3 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 text-sm">
      <span className="text-emerald-800"><strong>{cupon.codigo}</strong> · {cupon.porcentaje}% OFF en productos</span>
      <button type="button" onClick={() => onCambio(null)} className="text-xs font-bold text-slate-600 underline">Quitar</button>
    </div>
  );
  return (
    <form onSubmit={aplicar} className="mt-3">
      <div className="flex gap-2">
        <input className={`${campo} uppercase placeholder:normal-case min-w-0`} placeholder="Cupón de descuento" aria-label="Cupón de descuento" autoComplete="off" maxLength={30}
          value={codigo} onChange={e => { setCodigo(e.target.value); setError(''); }} />
        <button type="submit" disabled={buscando || !codigo.trim()} className="px-4 rounded-xl border-2 border-[#1B4F8C] text-[#1B4F8C] disabled:opacity-50 text-sm font-black">Aplicar</button>
      </div>
      {error && <p role="alert" className="text-xs text-red-600 font-semibold mt-1">{error}</p>}
    </form>
  );
}

/** pagado = aprobado o en espera. Si no se puede averiguar, 'pagado': la página de resultado sigue consultando. */
async function estadoPago(resultado: string): Promise<'pagado' | 'rechazado' | 'sin-pago'> {
  try {
    const res = await fetch(`/api/checkout/webhook${resultado.slice(resultado.indexOf('?'))}`);
    const j = await res.json() as { ok: boolean; estado?: string; total?: number };
    if (!j.ok) return 'pagado';
    if (j.estado === 'rechazado') return 'rechazado';
    // pendiente sin total = en Mobbex no hay ninguna operación: cerró la ventana sin pagar.
    return j.estado === 'pendiente' && j.total === undefined ? 'sin-pago' : 'pagado';
  } catch { return 'pagado'; }
}

export function PagarView({ items }: { items: CartItem[] }) {
  const [cliente, setCliente] = useState(() => guardado(sessionStorage, 'samaco_cliente', CLIENTE_VACIO));
  const [fact, setFact] = useState<DatosFacturacion>(() => guardado(localStorage, 'samaco_facturacion', FACTURACION_VACIA));
  const [tipoEntrega, setTipoEntrega] = useState<'retiro' | 'envio' | ''>('');
  const [sucursal, setSucursal] = useState('');
  const [dir, setDir] = useState<Direccion>(() => ({ ...guardado(sessionStorage, 'samaco_direccion', DIRECCION_VACIA), provincia: PROVINCIA_ENTREGA }));
  const [medio, setMedio] = useState<MedioCheckout | ''>('');
  const [cupon, setCupon] = useState<Cupon | null>(null);
  // Mismo intento = mismo pedido: si la red falla y se reenvía, el servidor no lo duplica. Cambia si cambia el pedido.
  const intento = useMemo(() => crypto.randomUUID(), [items, medio, tipoEntrega, sucursal, dir, cupon]);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  /** Email de la cuenta con la que ingresó: la compra queda siempre ahí (el servidor también lo exige). */
  const [cuenta, setCuenta] = useState<string | null>(null);

  // Con sesión iniciada, el email es el de la cuenta y el resto se completa con lo que falte.
  useEffect(() => {
    if (!haySesion()) return;
    api<Partial<typeof CLIENTE_VACIO>>('/api/cuenta/pedidos?datos=1').then(({ status, body }) => {
      if (status !== 200) return;
      if (body.email) setCuenta(body.email);
      setCliente(c => ({ nombre: c.nombre || body.nombre || '', apellido: c.apellido || body.apellido || '', email: body.email || c.email, telefono: c.telefono || body.telefono || '' }));
    }).catch(() => { /* se completa a mano */ });
  }, []);

  useEffect(() => { try { sessionStorage.setItem('samaco_cliente', JSON.stringify(cliente)); sessionStorage.setItem('samaco_direccion', JSON.stringify(dir)); } catch { /* storage bloqueado */ } }, [cliente, dir]);

  const lineas = useMemo(() => items.map(i => ({ variantId: i.product.variantId, cantidad: i.quantity })), [items]);

  // Inicio del pago, una vez por visita a /pagar, a precio de lista (todavía no eligió el medio).
  useEffect(() => { medirInicioPago(items.map(i => itemMedido(i.product, i.quantity))); }, []);

  // Si deja la compra por la mitad, Samaco le manda un recordatorio (api/correo.ts). Nunca frena ni demora el pago.
  useEffect(() => {
    if (!lineas.length || !/^\S+@\S+\.[a-z]{2,}$/i.test(cliente.email)) return;
    const t = setTimeout(() => {
      fetch('/api/correo?carrito', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
        body: JSON.stringify({ email: cliente.email.trim(), nombre: cliente.nombre, lineas }),
      }).catch(() => { /* sin recordatorio */ });
    }, 2500);
    return () => clearTimeout(t);
  }, [cliente.email, cliente.nombre, lineas]);

  const fueraDeZona = codigoPostalValido(dir.codigoPostal) && !codigoPostalDeMendoza(dir.codigoPostal);
  const lista = items.reduce((a, i) => a + i.product.price * i.quantity, 0);
  const contado = items.reduce((a, i) => a + i.product.cashPrice * i.quantity, 0);
  // Lo que se paga por los productos con el cupón aplicado. El envío se calcula sobre la lista, sin el cupón.
  const netoLista = lista - montoCupon(lista, cupon);
  const netoContado = contado - montoCupon(contado, cupon);
  const conDescuento = medio === 'transferencia' || medio === 'efectivo';
  const elegida = tipoEntrega === 'envio' ? envioPara(dir, lista) : undefined;
  const costoEntrega = elegida?.costo ?? 0;
  const [planes, setPlanes] = useState<PlanTarjeta[]>([]);
  const [planesFalla, setPlanesFalla] = useState(false);
  const [planId, setPlanId] = useState('');
  const eligePlan = medio === 'tarjeta' && costoEntrega > 0;
  const plan = eligePlan ? planes.find(p => p.id === planId) : undefined;
  const total = plan ? Math.round(totalConPlan(netoLista, costoEntrega, plan.porcentaje)) : (conDescuento ? netoContado : netoLista) + costoEntrega;
  useEffect(() => {
    if (!eligePlan) return;
    let vigente = true;
    setPlanesFalla(false);
    fetch(`/api/checkout/crear?planes=${netoLista + costoEntrega}`).then(r => r.json())
      .then((j: { ok: boolean; planes?: PlanTarjeta[] }) => { if (vigente) { setPlanes(j.planes ?? []); setPlanesFalla(!j.planes?.length); } })
      .catch(() => { if (vigente) setPlanesFalla(true); });
    return () => { vigente = false; };
  }, [eligePlan, netoLista, costoEntrega]);

  /** Los productos al precio que se paga con ese medio (contado o lista), con el cupón ya descontado. */
  const itemsMedidos = (m: MedioCheckout | '') =>
    items.map(i => itemMedido(i.product, i.quantity,
      Math.round((m === 'transferencia' || m === 'efectivo' ? i.product.cashPrice : i.product.price) * (100 - (cupon?.porcentaje ?? 0))) / 100));

  const elegirEntrega = (t: 'retiro' | 'envio') => {
    if (t !== tipoEntrega) medirEntrega(itemsMedidos(medio), t);
    setTipoEntrega(t);
    if (t === 'envio' && medio === 'efectivo') setMedio('');
  };

  const elegirMedio = (m: MedioCheckout) => {
    if (m !== medio) medirMedioPago(itemsMedidos(m), m);
    setMedio(m);
  };

  const validar = (): string | null => {
    if (!cliente.nombre.trim() || !cliente.apellido.trim() || !/^\S+@\S+\.\S+$/.test(cliente.email) || cliente.telefono.replace(/\D/g, '').length < 8) return 'Completá nombre, apellido, email y teléfono.';
    const errFact = Object.values(validarFacturacion(fact));
    if (errFact.length) return errFact[0] ?? 'Revisá los datos de facturación.';
    if (!tipoEntrega) return 'Elegí si retirás en sucursal o querés envío.';
    if (tipoEntrega === 'retiro' && !sucursal) return 'Elegí en qué sucursal retirás.';
    if (tipoEntrega === 'envio') {
      const e = errorDireccion(dir);
      if (e) return e;
    }
    if (!medio) return 'Elegí cómo querés pagar.';
    if (eligePlan && !plan) return 'Elegí con qué plan querés pagar.';
    return null;
  };

  const pagar = async () => {
    const e = validar();
    setError(e);
    if (e || enviando) return;
    setEnviando(true);
    try {
      const visita = await visitaAnalytics();
      const { body: json } = await api<{ ok: boolean; id?: string; url?: string; resultado?: string; pedido?: string; error?: string }>('/api/checkout/crear', {
        method: 'POST',
        body: JSON.stringify({
          medio, lineas, subtotal: conDescuento ? contado : lista, cliente, facturacion: fact, intento, visita, ...(plan && { plan: plan.id }), ...(cupon && { cupon: cupon.codigo }),
          entrega: tipoEntrega === 'retiro' ? { tipo: 'retiro', sucursal } : { tipo: 'envio', direccion: dir, costo: costoEntrega },
        }),
      });
      if (!json.ok) throw new Error(json.error ?? 'No pudimos iniciar el pago.');
      try { localStorage.setItem('samaco_facturacion', JSON.stringify(fact)); } catch { /* storage bloqueado */ }
      // Para medir la compra en la confirmación: cada producto al precio que paga (contado o lista), sin el envío.
      guardarCompra({
        items: itemsMedidos(medio),
        shipping: costoEntrega, payment_type: medio as MedioCheckout,
      });
      if (json.pedido) {
        // Transferencia o efectivo: el pedido ya está creado, queda pendiente de pago.
        sessionStorage.setItem('samaco_transferencia', JSON.stringify(json));
        window.location.href = '/pagar/resultado?transferencia=1';
        return;
      }
      await abrirMobbex(json.id!, json.url!);
      // La ventana se cerró: el servidor le pregunta a Mobbex si se pagó (y crea el pedido). Así nadie paga dos veces
      // por volver al formulario después de un pago aprobado.
      const estado = await estadoPago(json.resultado!);
      if (estado === 'pagado') { window.location.href = json.resultado!; return; }
      if (estado === 'rechazado') setError('El pago fue rechazado y no se te cobró. Probá con otra tarjeta u otro medio de pago.');
      setEnviando(false);
    } catch (err) {
      setError((err as Error).message);
      setEnviando(false);
    }
  };

  const set = (k: keyof typeof cliente) => (e: ChangeEvent<HTMLInputElement>) => setCliente({ ...cliente, [k]: e.target.value });
  const setD = (k: keyof Direccion) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setDir({ ...dir, [k]: e.target.value.slice(0, 120) });

  const localidades = Object.keys(departamentoPorNombre(dir.departamento)?.localidades ?? {});
  const elegirDepartamento = (nombre: string) => {
    const depto = departamentoPorNombre(nombre);
    const suyas = Object.keys(depto?.localidades ?? {});
    setDir({ ...dir, departamento: nombre, localidad: suyas.length === 1 ? suyas[0] : '', codigoPostal: depto?.cp ?? '' });
  };
  // El autocompletado del navegador trae "Benegas 900" junto: se separa. "Ruta 40" y "Calle 3" son nombres.
  const separarNumero = () => {
    const m = /^(.*\S)\s+(\d{1,5})$/.exec(dir.calle.trim());
    if (m && !dir.numero.trim() && !/^(ruta|calle|carril|rn|rp)\b[^\d]*$/i.test(m[1])) setDir({ ...dir, calle: m[1], numero: m[2] });
  };

  if (!items.length) return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="container mx-auto px-4 max-w-2xl py-16 text-center">
      <h1 className="text-2xl font-black text-slate-800 mb-2">Finalizar compra</h1>
      <p className="text-slate-600">Tu carrito está vacío.</p>
    </motion.div>
  );

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="container mx-auto px-4 max-w-5xl py-8">
      <h1 className="text-2xl font-black text-slate-800 mb-6">Finalizar compra</h1>
      <div className="grid lg:grid-cols-[1fr_340px] gap-8 items-start">
        <div className="space-y-8 min-w-0">
          <Seccion n={1} titulo="Tus datos">
            {cuenta
              ? <p className="text-sm text-slate-600">Esta compra queda en tu cuenta <strong className="break-all">{cuenta}</strong>.</p>
              : !haySesion() && cuentasDisponibles && (
                <p className="text-sm text-slate-600">¿Tenés cuenta?{' '}
                  <button type="button" onClick={() => { void iniciarLogin('', '/pagar'); }} className="font-bold text-[#1B4F8C] underline underline-offset-2">Ingresá</button>
                  {' '}y seguí tu pedido desde "Mis compras".</p>
              )}
            <div className="grid grid-cols-2 gap-3">
              <input className={campo} placeholder="Nombre" aria-label="Nombre" autoComplete="given-name" value={cliente.nombre} onChange={set('nombre')} />
              <input className={campo} placeholder="Apellido" aria-label="Apellido" autoComplete="family-name" value={cliente.apellido} onChange={set('apellido')} />
              {!cuenta && <input className={`${campo} col-span-2 sm:col-span-1`} type="email" placeholder="Email" aria-label="Email" autoComplete="email" value={cliente.email} onChange={set('email')} />}
              <input className={`${campo} col-span-2 ${cuenta ? '' : 'sm:col-span-1'}`} type="tel" placeholder="Teléfono" aria-label="Teléfono" autoComplete="tel" value={cliente.telefono} onChange={set('telefono')} />
            </div>
            <p className="text-xs text-slate-500">Si no terminás la compra, te mandamos un recordatorio por email.</p>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tipo de factura">
              {([['consumidor', 'Consumidor final'], ['a', 'Factura A']] as const).map(([tipo, label]) => (
                <button key={tipo} type="button" role="radio" aria-checked={fact.tipo === tipo} onClick={() => setFact({ ...fact, tipo })}
                  className={`py-2 rounded-xl border-2 text-xs font-black ${fact.tipo === tipo ? 'border-[#1B4F8C] bg-[#1B4F8C] text-white' : 'border-slate-200 text-slate-600'}`}>{label}</button>
              ))}
            </div>
            {fact.tipo === 'consumidor' ? (
              <input className={campo} inputMode="numeric" placeholder="DNI (sin puntos)" aria-label="DNI" value={fact.dni}
                onChange={e => setFact({ ...fact, dni: e.target.value.replace(/\D/g, '').slice(0, 8) })} />
            ) : (
              <div className="space-y-3">
                <input className={campo} inputMode="numeric" placeholder="CUIT" aria-label="CUIT" value={formatoCuit(fact.cuit)}
                  onChange={e => setFact({ ...fact, cuit: e.target.value.replace(/\D/g, '').slice(0, 11) })} />
                <input className={campo} placeholder="Razón social" aria-label="Razón social" value={fact.razonSocial} onChange={e => setFact({ ...fact, razonSocial: e.target.value.slice(0, 120) })} />
                <input className={campo} placeholder="Domicilio fiscal (calle y número)" aria-label="Domicilio fiscal" value={fact.domicilio} onChange={e => setFact({ ...fact, domicilio: e.target.value.slice(0, 120) })} />
                <div className="grid grid-cols-[1fr_96px] gap-2">
                  <input className={campo} placeholder="Localidad fiscal" aria-label="Localidad fiscal" value={fact.localidad} onChange={e => setFact({ ...fact, localidad: e.target.value.slice(0, 80) })} />
                  <input className={campo} placeholder="C. P." aria-label="Código postal fiscal" value={fact.codigoPostal} onChange={e => setFact({ ...fact, codigoPostal: e.target.value.slice(0, 8) })} />
                </div>
                <select className={campo} aria-label="Provincia fiscal" value={fact.provincia} onChange={e => setFact({ ...fact, provincia: e.target.value })}>
                  {PROVINCIAS.map(p => <option key={p}>{p}</option>)}
                </select>
              </div>
            )}
          </Seccion>

          <Seccion n={2} titulo="Entrega">
            <div className="space-y-2" role="radiogroup" aria-label="Entrega">
              <Opcion nombre="entrega" valor="retiro" elegido={tipoEntrega === 'retiro'} onElegir={() => elegirEntrega('retiro')}
                icono={<MapPin className="w-5 h-5" />} titulo="Retiro en sucursal" derecha="Gratis">
                <div className="space-y-2 border-t border-blue-100 pt-3" role="radiogroup" aria-label="Sucursal de retiro">
                  {SUCURSALES.map(s => (
                    <Opcion key={s.id} nombre="sucursal" valor={s.id} elegido={sucursal === s.id} onElegir={() => setSucursal(s.id)}
                      titulo={s.name} detalle={<>{s.address}<br />{s.hours}</>} />
                  ))}
                </div>
              </Opcion>
              <Opcion nombre="entrega" valor="envio" elegido={tipoEntrega === 'envio'} onElegir={() => elegirEntrega('envio')}
                icono={<Truck className="w-5 h-5" />} titulo="Envío a domicilio" detalle="Solo en la provincia de Mendoza · Despacho en 48 hs">
                <div className="space-y-3 border-t border-blue-100 pt-3">
                  <div className="grid grid-cols-[1fr_96px] gap-2">
                    <input className={campo} placeholder="Calle" aria-label="Calle" autoComplete="address-line1" value={dir.calle} onChange={setD('calle')} onBlur={separarNumero} />
                    <input className={campo} placeholder="Número" aria-label="Número" autoComplete="off" value={dir.numero} onChange={setD('numero')} />
                  </div>
                  <input className={campo} placeholder="Piso, depto o referencias (opcional)" aria-label="Piso, depto o referencias" autoComplete="address-line2" value={dir.detalle} onChange={setD('detalle')} />
                  <select className={campo} aria-label="Departamento" value={dir.departamento} onChange={e => elegirDepartamento(e.target.value)}>
                    <option value="">Elegí el departamento</option>
                    {DEPARTAMENTOS.map(d => <option key={d.nombre}>{d.nombre}</option>)}
                  </select>
                  <div className="grid grid-cols-[1fr_96px] gap-2">
                    <select className={campo} aria-label="Localidad" disabled={!dir.departamento} value={localidades.includes(dir.localidad) ? dir.localidad : ''} onChange={setD('localidad')}>
                      <option value="">Elegí la localidad</option>
                      {localidades.map(l => <option key={l}>{l}</option>)}
                    </select>
                    <input className={campo} placeholder="C. P." aria-label="Código postal" autoComplete="postal-code" value={dir.codigoPostal} onChange={setD('codigoPostal')} />
                  </div>
                  <p className="text-xs text-slate-600">Si tu localidad no está, elegí la más cercana y aclaralo en las referencias.</p>
                  <p className="text-xs text-slate-600">Provincia: <strong>{PROVINCIA_ENTREGA}</strong>. No hacemos envíos a otras provincias.</p>
                  <div aria-live="polite" className="space-y-2">
                    {fueraDeZona && <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">Ese código postal no es de Mendoza. {FUERA_DE_ZONA}</p>}
                    {elegida ? (
                      <div className="bg-white border border-slate-200 rounded-xl px-3 py-2.5">
                        <p className="flex justify-between text-sm font-black text-slate-800"><span>Costo de envío</span><span>{costoEntrega ? fmt(costoEntrega) : 'Gratis'}</span></p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {lista >= ENVIO_SIN_CARGO_DESDE ? `Los primeros ${KM_SIN_CARGO} km son gratis.` : `Con compras desde ${fmt(ENVIO_SIN_CARGO_DESDE)}, los primeros ${KM_SIN_CARGO} km son gratis.`}
                        </p>
                      </div>
                    ) : <p className="text-xs text-slate-500">Elegí departamento y localidad para ver el costo.</p>}
                  </div>
                </div>
              </Opcion>
            </div>
          </Seccion>

          <Seccion n={3} titulo="¿Cómo querés pagar?">
            <div className="space-y-2" role="radiogroup" aria-label="Medio de pago">
              <Opcion nombre="medio" valor="transferencia" elegido={medio === 'transferencia'} onElegir={() => elegirMedio('transferencia')}
                icono={<Landmark className="w-5 h-5" />} titulo="Transferencia bancaria" detalle="Confirmás el pedido y te mostramos los datos de la cuenta"
                derecha={<>{fmt(netoContado + costoEntrega)}<span className="block text-[10px] text-emerald-700">15% OFF</span></>} />
              <Opcion nombre="medio" valor="tarjeta" elegido={medio === 'tarjeta'} onElegir={() => elegirMedio('tarjeta')}
                icono={<CreditCard className="w-5 h-5" />} titulo="Tarjeta de débito o crédito" detalle="En 1 pago o en cuotas"
                derecha={fmt(netoLista + costoEntrega)}>
                {eligePlan
                  ? <ElegirPlan productos={netoLista} envio={costoEntrega} planes={planes} falla={planesFalla} elegido={planId} onElegir={setPlanId} />
                  : <PlanesTarjeta monto={netoLista} />}
              </Opcion>
              <Opcion nombre="medio" valor="efectivo" elegido={medio === 'efectivo'} onElegir={() => elegirMedio('efectivo')} deshabilitado={tipoEntrega === 'envio'}
                icono={<Banknote className="w-5 h-5" />} titulo="Efectivo en sucursal" detalle={tipoEntrega === 'envio' ? 'Solo con retiro en sucursal' : 'Pagás cuando retirás'}
                derecha={<>{fmt(netoContado)}<span className="block text-[10px] text-emerald-700">15% OFF</span></>} />
            </div>
          </Seccion>
        </div>

        <aside className="bg-white border border-slate-200 rounded-2xl p-5 lg:sticky lg:top-6" aria-label="Resumen del pedido">
          <h2 className="font-black text-slate-800 mb-3">Tu pedido</h2>
          <ul className="space-y-2 text-sm max-h-64 overflow-y-auto">
            {items.map(i => (
              <li key={i.product.id} className="flex justify-between gap-3">
                <span className="text-slate-700">{i.product.name} <span className="text-slate-500">×{i.quantity}{i.product.m2PorCaja ? ` ${i.quantity === 1 ? 'caja' : 'cajas'} (${fmtM2(i.quantity * i.product.m2PorCaja)})` : ''}</span></span>
                <span className="font-bold shrink-0">{fmt(i.product.price * i.quantity)}</span>
              </li>
            ))}
          </ul>
          <CampoCupon cupon={cupon} onCambio={c => { setCupon(c); setError(null); }} />
          <dl className="text-sm border-t border-slate-200 mt-3 pt-3 space-y-1.5">
            <div className="flex justify-between"><dt className="text-slate-600">Subtotal</dt><dd>{fmt(lista)}</dd></div>
            {conDescuento && <div className="flex justify-between text-emerald-700 font-bold"><dt>15% OFF {medio === 'efectivo' ? 'efectivo' : 'transferencia'}</dt><dd>−{fmt(lista - contado)}</dd></div>}
            {cupon && <div className="flex justify-between text-emerald-700 font-bold"><dt>Cupón {cupon.codigo} ({cupon.porcentaje}% OFF)</dt><dd>−{fmt(conDescuento ? contado - netoContado : lista - netoLista)}</dd></div>}
            {plan && plan.porcentaje !== 0 && (
              <div className={`flex justify-between ${plan.porcentaje < 0 ? 'text-emerald-700 font-bold' : 'text-slate-600'}`}>
                <dt>{plan.porcentaje < 0 ? `${-plan.porcentaje}% OFF en productos` : 'Interés del plan'}</dt>
                <dd>{plan.porcentaje < 0 ? '−' : '+'}{fmt(Math.abs(total - netoLista - costoEntrega))}</dd>
              </div>
            )}
            <div className="flex justify-between"><dt className="text-slate-600">Entrega</dt>
              <dd>{tipoEntrega === 'retiro' ? 'Retiro gratis' : elegida ? (costoEntrega ? fmt(costoEntrega) : 'Gratis') : 'A definir'}</dd></div>
            <div className="flex justify-between items-baseline border-t border-slate-200 pt-2 text-slate-800"><dt className="font-black">Total</dt><dd className="font-black text-2xl">{fmt(total)}</dd></div>
          </dl>
          {medio === 'tarjeta' && !plan && <p className="text-xs text-slate-500 mt-1">El total final depende del plan: los descuentos e intereses se aplican al elegir las cuotas.</p>}
          {error && <p role="alert" className="text-sm text-red-600 font-semibold mt-3">{error}</p>}
          <button onClick={pagar} disabled={enviando}
            className="w-full mt-4 py-3.5 bg-[#E8593C] hover:bg-[#d14a2f] disabled:bg-slate-300 text-white font-black rounded-2xl transition-colors">
            {enviando ? 'Procesando…' : medio === 'tarjeta' ? (eligePlan ? 'Cargar tarjeta' : 'Cargar tarjeta y elegir cuotas') : medio ? 'Confirmar pedido' : 'Pagar'}
          </button>
          <p className="text-[11px] text-slate-500 mt-2 text-center leading-snug">Al confirmar aceptás los <a href="/terminos" target="_blank" rel="noreferrer" className="underline">Términos y condiciones</a> y la <a href="/privacidad" target="_blank" rel="noreferrer" className="underline">Política de privacidad</a>.</p>
        </aside>
      </div>
    </motion.div>
  );
}

/** Vuelta de Mobbex: confirma el pago y crea el pedido (si el webhook todavía no llegó). */
export function ResultadoView({ onPagado }: { onPagado: () => void }) {
  const [r, setR] = useState<{ estado: string; pedido?: string; total?: number; cuotas?: string; sucursal?: string; medio?: string } | 'error' | null>(null);
  const emailCompra = guardado(sessionStorage, 'samaco_cliente', CLIENTE_VACIO).email;

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('transferencia')) {
      try {
        const t = JSON.parse(sessionStorage.getItem('samaco_transferencia') ?? 'null');
        if (!t?.pedido) throw new Error();
        onPagado();
        setR({ estado: 'transferencia', pedido: t.pedido, total: t.total, sucursal: t.sucursal, cuotas: t.instrucciones ?? '', medio: t.medio });
        // Transferencia o efectivo: queda como pedido pendiente; la venta se cuenta cuando Samaco lo marca pagado en Shopify.
        medirPedido(String(t.pedido));
      } catch { setR('error'); }
      return;
    }
    // `p` lleva los datos del comprador: se saca de la dirección enseguida para que no llegue a Google (lib/medicion.ts).
    // Queda en la sesión, así recargar la página sigue funcionando.
    let p = q.get('p');
    try {
      if (p) {
        sessionStorage.setItem('samaco_resultado', p);
        window.history.replaceState(window.history.state, '', window.location.pathname);
      } else p = sessionStorage.getItem('samaco_resultado');
    } catch { /* sin sessionStorage: se deja en la dirección */ }
    if (!p) { setR('error'); return; }
    let intentos = 0;
    const consultar = async () => {
      try {
        const res = await fetch(`/api/checkout/webhook?p=${encodeURIComponent(p)}`);
        const json = await res.json();
        if (!json.ok) throw new Error();
        if ((json.estado === 'pendiente' || json.estado === 'procesando') && ++intentos < 6) return void setTimeout(consultar, 2500);
        // Pendiente con total = Mobbex tiene el pago (ej. en revisión antifraude): se vacía el carrito para que no pague dos veces.
        if (['creado', 'existente', 'procesando'].includes(json.estado) || (json.estado === 'pendiente' && json.total !== undefined)) onPagado();
        // Tarjeta: solo con el pago aprobado y el pedido creado (con su número). La venta la manda el servidor.
        if ((json.estado === 'creado' || json.estado === 'existente') && json.pedido) medirPedido(String(json.pedido));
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
            <p className="text-sm text-slate-600 mt-4 whitespace-pre-line">{r.medio === 'efectivo' ? 'Pagás en efectivo en la sucursal cuando retirás.' : r.cuotas || 'Te enviamos por mail los datos para transferir. Cuando acreditemos el pago, preparamos tu pedido.'}</p>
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
        : r.total !== undefined ? (
          <>
            <h1 className="text-2xl font-black text-slate-800 mb-2">Estamos revisando tu pago</h1>
            <p className="text-slate-600">Recibimos tu pago de <strong>{fmt(r.total)}</strong> y está en revisión. <strong>No hace falta que vuelvas a pagar.</strong></p>
            <p className="text-sm text-slate-500 mt-2">Cuando se apruebe, registramos tu pedido y te llega la confirmación por mail.</p>
          </>
        )
        : <p className="text-slate-700">Todavía no vemos el pago acreditado. Si ya lo hiciste, se actualiza en unos minutos.</p>}
      {r !== null && r !== 'error' && r.estado !== 'rechazado' && (
        <>
          {/* Sin sesión, el ingreso abre con el email de la compra ya escrito: así encuentra este pedido. */}
          <a href="/cuenta" onClick={e => { if (haySesion() || !cuentasDisponibles) return; e.preventDefault(); void iniciarLogin(emailCompra, '/cuenta'); }}
            className="inline-block mt-6 bg-[#1B4F8C] hover:bg-[#163f70] text-white font-black text-sm rounded-xl px-5 py-3">Seguir mi pedido</a>
          {!haySesion() && emailCompra && <p className="text-xs text-slate-500 mt-2">Entrás con <strong>{emailCompra}</strong>, el mail de esta compra.</p>}
        </>
      )}
    </motion.div>
  );
}
