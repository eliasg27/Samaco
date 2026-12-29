// POST /api/checkout/crear — con tarjeta, arma el pago en Mobbex; con transferencia o efectivo, crea el pedido pendiente de pago.
// El navegador manda QUÉ compra (variante + cantidad) y sus datos; los precios se leen acá de Shopify,
// nunca se confía en el precio que manda el navegador.
// GET /api/checkout/crear?cupon=<código> — dice si el cupón existe y está vigente (si esta persona ya lo usó se controla al pagar).
// GET /api/checkout/crear?planes=<total> — planes de tarjeta vigentes en Mobbex (para elegir uno cuando hay envío).
import { randomBytes } from 'node:crypto';
import { admin, clienteLogueado, respuesta, SE_VENDE } from '../_lib/shopify.js';
import { crearCheckout, planesDisponibles, sellar } from '../_lib/mobbex.js';
import { visitaValida } from '../_lib/analytics.js';
import { excedido, ipDe } from '../_lib/limite.js';
import { aAtributos, dniValido, validarFacturacion, type DatosFacturacion } from '../../src/lib/facturacion.js';
import { DIRECCION_VACIA, envioPara, errorDireccion, type Direccion, type MedioCheckout } from '../../src/lib/entrega.js';
import { m2PorCaja, precioCaja } from '../../src/lib/caja.js';
import { montoParaMobbex, totalConPlan } from '../../src/lib/planes.js';
import { montoCupon } from '../../src/lib/cupon.js';
import { sucursalPorId } from '../../src/lib/sucursales.js';
import { buscarCupon, cuponUsado, soltarCupon, usarCupon } from '../_lib/cupones.js';
import { ResultadoIncierto } from '../_lib/candado.js';
import { crearOrdenTransferencia, SinStock, type Entrega, type PedidoPendiente } from '../_lib/pedido.js';

interface Entrada {
  medio?: MedioCheckout;
  /** Productos sin envío, como los vio el cliente: si el precio cambió, se le avisa antes de cobrar. */
  subtotal?: number;
  lineas?: { variantId?: string; cantidad?: number }[];
  cliente?: { nombre?: string; apellido?: string; email?: string; telefono?: string };
  facturacion?: DatosFacturacion;
  /** Retiro (sucursal) o envío (dirección + costo que vio el cliente; se vuelve a calcular acá). */
  entrega?: { tipo?: 'retiro' | 'envio'; sucursal?: string; direccion?: Partial<Direccion>; costo?: number };
  /** Tarjeta con envío: id del plan elegido (src/lib/planes.ts). El descuento no se aplica al envío. */
  plan?: string;
  /** Código de cupón. El monto se calcula acá, sobre los productos. */
  cupon?: string;
  /** Id del intento (uuid del navegador): si se reenvía el mismo pedido por transferencia, no se duplica. */
  intento?: string;
  /** Visita de Analytics (client_id y session_id), si el navegador la pudo leer. */
  visita?: unknown;
}

interface Variante {
  id: string; price: string; inventoryQuantity: number | null; inventoryPolicy: 'DENY' | 'CONTINUE'; inventoryItem: { tracked: boolean };
  product: { title: string; status: string; contado: { value: string } | null; caja: { value: string } | null };
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  if (params.has('cupon')) {
    if (excedido(`cupon:${ipDe(request)}`, 20, 15 * 60_000)) return respuesta(429, { ok: false, error: 'Demasiados intentos. Probá en unos minutos.' });
    const r = buscarCupon(params.get('cupon'));
    return 'error' in r ? respuesta(404, { ok: false, error: r.error }) : respuesta(200, { ok: true, cupon: r.cupon });
  }
  const total = Number(params.get('planes'));
  if (!(total > 0) || total > 1e9) return respuesta(400, { ok: false });
  if (excedido(`planes:${ipDe(request)}`, 60, 15 * 60_000)) return respuesta(429, { ok: false });
  try {
    return respuesta(200, { ok: true, planes: (await planesDisponibles(total)).map(({ sources, installments, ...p }) => p) });
  } catch (e) {
    console.error('[checkout/planes]', (e as Error).message);
    return respuesta(502, { ok: false });
  }
}

export async function POST(request: Request) {
  if (excedido(`checkout:${ipDe(request)}`, 10, 15 * 60_000)) return respuesta(429, { ok: false, error: 'Demasiados intentos. Probá en unos minutos.' });
  let input: Entrada;
  try { input = await request.json(); } catch { return respuesta(400, { ok: false, error: 'Datos inválidos.' }); }

  const c = input.cliente ?? {};
  // Con la sesión iniciada la compra queda en esa cuenta, aunque el formulario traiga otro email.
  const autorizacion = request.headers.get('authorization');
  const sesion = autorizacion ? await clienteLogueado(autorizacion).catch(() => null) : null;
  if (sesion?.email) c.email = sesion.email;
  const f = input.facturacion;
  const lineasIn = (input.lineas ?? []).filter((l) => l.variantId?.startsWith('gid://shopify/ProductVariant/') && Number.isInteger(l.cantidad) && l.cantidad! > 0 && l.cantidad! <= 999);
  // Una línea por variante: el stock se controla sobre el total pedido.
  const cantidades = new Map<string, number>();
  for (const l of lineasIn) cantidades.set(l.variantId!, (cantidades.get(l.variantId!) ?? 0) + l.cantidad!);
  if (!lineasIn.length || lineasIn.length > 20) return respuesta(400, { ok: false, error: 'El carrito está vacío.' });
  if (!c.nombre?.trim() || !c.apellido?.trim() || !/^\S+@\S+\.\S+$/.test(c.email ?? '') || (c.telefono ?? '').replace(/\D/g, '').length < 8) {
    return respuesta(400, { ok: false, error: 'Completá nombre, apellido, email y teléfono.' });
  }
  if (!f || Object.keys(validarFacturacion(f)).length) return respuesta(400, { ok: false, error: 'Revisá los datos de facturación.' });
  const medio = input.medio;
  if (medio !== 'tarjeta' && medio !== 'transferencia' && medio !== 'efectivo') return respuesta(400, { ok: false, error: 'Elegí cómo querés pagar.' });
  const ent = input.entrega ?? {};
  const esEnvio = ent.tipo === 'envio';
  const sucursal = esEnvio ? undefined : sucursalPorId(ent.sucursal);
  if (!esEnvio && !sucursal) return respuesta(400, { ok: false, error: 'Elegí en qué sucursal retirás.' });
  if (esEnvio && medio === 'efectivo') return respuesta(400, { ok: false, error: 'El pago en efectivo es solo con retiro en sucursal.' });
  const direccion = Object.fromEntries(Object.keys(DIRECCION_VACIA).map((k) => [k, String(ent.direccion?.[k as keyof Direccion] ?? '').trim().slice(0, 120)])) as unknown as Direccion;
  const errorDir = esEnvio ? errorDireccion(direccion) : null;
  if (errorDir) return respuesta(400, { ok: false, error: errorDir });
  const dni = f.tipo === 'consumidor' ? f.dni.replace(/\D/g, '') : f.cuit.replace(/\D/g, '');
  if (f.tipo === 'consumidor' && !dniValido(dni)) return respuesta(400, { ok: false, error: 'DNI inválido.' });

  const buscado = input.cupon ? buscarCupon(input.cupon) : null;
  if (buscado && 'error' in buscado) return respuesta(409, { ok: false, error: `${buscado.error} Quitalo para seguir.` });
  const cupon = buscado && 'cupon' in buscado ? buscado.cupon : undefined;

  try {
    // Precio de lista vigente en Shopify (pago con tarjeta = precio de lista; los descuentos de plan los aplica Mobbex).
    const { nodes } = await admin<{ nodes: (Variante | null)[] }>(
      `query($ids: [ID!]!) { nodes(ids: $ids) { ... on ProductVariant { id price inventoryQuantity inventoryPolicy inventoryItem { tracked } product { title status contado: metafield(namespace: "samaco", key: "precio_contado") { value } caja: metafield(namespace: "samaco", key: "m2_por_caja") { value } } } } }`,
      { ids: [...cantidades.keys()] });
    const lineas: PedidoPendiente['lineas'] = [];
    const faltantes: string[] = [];
    /** Productos a precio de lista: de este monto depende el envío, sin importar cómo paga. */
    let montoLista = 0;
    for (const [variantId, cantidad] of cantidades) {
      const v = nodes.find((n) => n?.id === variantId);
      if (!v) return respuesta(409, { ok: false, error: 'Un producto del carrito ya no está disponible. Sacalo del carrito para seguir.' });
      if (!SE_VENDE.includes(v.product.status)) { faltantes.push(`${v.product.title}: ya no está disponible`); continue; }
      // Cerámicos: precio y stock vienen por m²; la cantidad del carrito son cajas enteras.
      const m2 = m2PorCaja(v.product.title, v.product.caja?.value);
      const stock = Math.max(0, Math.floor((v.inventoryQuantity ?? 0) / (m2 ?? 1)));
      if (v.inventoryItem.tracked && v.inventoryPolicy === 'DENY' && stock < cantidad) {
        faltantes.push(stock ? `${v.product.title}: ${stock === 1 ? `queda 1 ${m2 ? 'caja' : 'unidad'}` : `quedan ${stock} ${m2 ? 'cajas' : 'unidades'}`}` : `${v.product.title}: sin stock`);
        continue;
      }
      // Tarjeta: precio de lista (Mobbex aplica sus descuentos). Transferencia/efectivo: precio de contado (15% OFF).
      const lista = m2 ? precioCaja(Number(v.price), m2) : Number(v.price);
      const contado = v.product.contado ? precioCaja(Number(v.product.contado.value), m2 ?? 1) : Math.round(lista * 0.85);
      montoLista += Math.round(lista) * cantidad; // redondeado como en pantalla
      lineas.push({ variantId: v.id, cantidad, precio: medio === 'tarjeta' ? lista : contado, ...(m2 ? { m2 } : {}) });
    }
    if (faltantes.length) return respuesta(409, { ok: false, error: `No hay stock suficiente. ${faltantes.join(' · ')}. Corregilo en el carrito para seguir.` });
    const subtotal = lineas.reduce((a, l) => a + l.precio * l.cantidad, 0);
    const redondeo = 2 * lineas.reduce((a, l) => a + l.cantidad, 0);
    if (typeof input.subtotal === 'number' && Math.abs(subtotal - input.subtotal) > redondeo) {
      return respuesta(409, { ok: false, error: 'Cambió el precio de un producto del carrito. Recargá la página para ver el total actualizado.' });
    }
    let entrega: Entrega;
    if (esEnvio) {
      const opcion = envioPara(direccion, montoLista)!; // errorDireccion ya controló que la localidad esté en la lista
      if (opcion.costo !== ent.costo) return respuesta(409, { ok: false, error: 'Cambió el costo del envío. Recargá la página para ver el total actualizado.' });
      entrega = { tipo: 'envio', direccion, opcion };
    } else entrega = { tipo: 'retiro', sucursal: sucursal!.id };
    // El cupón va sobre los productos, después del 15% de contado y antes del plan de tarjeta. El envío no cambia.
    const descuentoCupon = montoCupon(subtotal, cupon);
    const productos = subtotal - descuentoCupon;
    const total = productos + (entrega.tipo === 'envio' ? entrega.opcion.costo : 0);

    const ref = medio !== 'tarjeta' && /^[0-9a-f-]{36}$/.test(input.intento ?? '')
      ? `SAM-${input.intento!.replace(/-/g, '')}` // sin guiones: los tags de Shopify admiten 40 caracteres
      : `SAM-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
    const pendiente: PedidoPendiente = {
      ref, lineas,
      cliente: { nombre: c.nombre.trim(), apellido: c.apellido.trim(), email: c.email!.trim().toLowerCase(), telefono: c.telefono!.trim(), dni },
      atributos: aAtributos(f),
      medio,
      entrega,
      visita: visitaValida(input.visita),
      ...(cupon && { cupon: { codigo: cupon.codigo, monto: descuentoCupon } }),
    };
    const YA_USADO = { ok: false, error: 'Ya usaste este cupón en otra compra: es de un solo uso por persona. Quitalo para seguir.' };
    if (medio !== 'tarjeta') {
      if (cupon && !await usarCupon(cupon.codigo, pendiente.cliente, ref)) return respuesta(409, YA_USADO);
      let pedido: string | null;
      try { pedido = await crearOrdenTransferencia(pendiente); } catch (e) {
        // Si no se sabe si el pedido se creó, el cupón queda anotado: se libera solo si el pedido no aparece.
        if (cupon && !(e instanceof ResultadoIncierto)) await soltarCupon(cupon.codigo, pendiente.cliente, ref).catch(() => {});
        throw e;
      }
      if (!pedido) return respuesta(503, { ok: false, error: 'Tu pedido se está procesando. Esperá unos segundos y volvé a confirmar.' });
      return respuesta(200, { ok: true, pedido, total, medio, sucursal: sucursal?.name, instrucciones: medio === 'transferencia' ? (process.env.TRANSFERENCIA_DATOS ?? '').replace(/\\n/g, '\n') : '' });
    }
    if (cupon && await cuponUsado(cupon.codigo, pendiente.cliente)) return respuesta(409, YA_USADO);
    const costoEnvio = entrega.tipo === 'envio' ? entrega.opcion.costo : 0;
    const plan = costoEnvio ? (await planesDisponibles(total)).find((p) => p.id === input.plan) : undefined;
    if (costoEnvio && !plan) return respuesta(409, { ok: false, error: 'Elegí con qué plan querés pagar. Si ya lo elegiste, recargá la página: pueden haber cambiado.' });
    const sello = sellar(pendiente);
    // Mobbex exige URLs públicas: en local se fuerza con CHECKOUT_ORIGEN (ej. el dominio de la tienda).
    const origen = process.env.CHECKOUT_ORIGEN ?? new URL(request.url).origin;
    const resultado = `/pagar/resultado?p=${encodeURIComponent(sello)}`;
    let dominio = new URL(origen).host;
    try { dominio = new URL(request.headers.get('origin') ?? origen).host; } catch { /* origin inválido: queda el del sitio */ }
    const mobbex = await crearCheckout({
      total: plan ? montoParaMobbex(productos, costoEnvio, plan.porcentaje) : total,
      ...(plan && { solo: { sources: plan.sources, installments: plan.installments } }),
      descripcion: `Samaco · ${lineas.reduce((a, l) => a + l.cantidad, 0)} producto(s)`,
      referencia: ref,
      cliente: { nombre: `${pendiente.cliente.nombre} ${pendiente.cliente.apellido}`, email: pendiente.cliente.email, dni, telefono: pendiente.cliente.telefono },
      dominio,
      urlRetorno: `${origen}${resultado}`,
      urlWebhook: `${origen}/api/checkout/webhook?p=${encodeURIComponent(sello)}`,
    });
    return respuesta(200, { ok: true, id: mobbex.id, url: mobbex.url, resultado, total: plan ? totalConPlan(productos, costoEnvio, plan.porcentaje) : total });
  } catch (e) {
    if (e instanceof SinStock) return respuesta(409, { ok: false, error: 'Se acaba de agotar un producto de tu carrito. Revisalo para seguir.' });
    console.error('[checkout/crear]', (e as Error).message);
    return respuesta(500, { ok: false, error: 'No pudimos iniciar el pago. Probá de nuevo.' });
  }
}
