// Pedidos de ayuda y arrepentimiento. Cada uno queda en Shopify → Contenido → Metaobjetos → "Solicitud de postventa"
// y, si el número de pedido y el contacto coinciden, también en el pedido: campo "Postventa" y tag.
// El arrepentimiento no exige registro y devuelve el código en el momento (Disposición 954/2025, arts. 1 y 5).
// Si el mail está configurado, avisa a Samaco y le confirma al cliente.
import { createHash } from 'node:crypto';
import { TIPOS, type DatosSolicitud } from '../../src/postventa/tipos.js';
import { correoListo, enviar } from './correo.js';
import { mailSolicitud, mailSolicitudInterna } from './plantillas.js';
import { admin } from './shopify.js';

interface Orden { id: string; name: string; email: string | null; phone: string | null; tags: string[]; cliente: { email: string | null; tel: { phoneNumber: string } | null } | null; telefono: { key: string; value: string }[]; postventa: { value: string } | null }

/** Sin letras ni números que se confundan (0/O, 1/I). Sale del `intento`: reenviar el mismo formulario da el mismo código. */
function codigoDe(tipo: string, intento: string): string {
  const abc = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const h = createHash('sha256').update(`postventa:${intento}`).digest();
  return `${tipo === 'arrepentimiento' ? 'AR' : 'PV'}-${Array.from(h.subarray(0, 7), (b) => abc[b % 32]).join('')}`;
}

const ultimos8 = (t: string | null | undefined) => (t ?? '').replace(/\D/g, '').slice(-8);

/** El pedido, solo si el contacto es el de la compra. */
async function ordenDe(numero: string, contacto: string): Promise<Orden | null> {
  const { orders } = await admin<{ orders: { nodes: Orden[] } }>(
    `query($q: String!) { orders(first: 5, query: $q) { nodes {
      id name email phone tags cliente: customer { email tel: defaultPhoneNumber { phoneNumber } } telefono: customAttributes { key value }
      postventa: metafield(namespace: "samaco", key: "postventa") { value }
    } } }`, { q: `name:#${numero}` });
  const o = orders.nodes.find((x) => x.name === `#${numero}`);
  if (!o) return null;
  const c = contacto.trim().toLowerCase();
  if (c.includes('@')) return [o.email, o.cliente?.email].some((e) => e?.toLowerCase() === c) ? o : null;
  const tel = ultimos8(c);
  return [o.phone, o.cliente?.tel?.phoneNumber, o.telefono.find((a) => a.key === 'telefono')?.value].some((t) => ultimos8(t).length === 8 && ultimos8(t) === tel) ? o : null;
}

export async function guardarSolicitud(d: DatosSolicitud, intento: string): Promise<string> {
  const codigo = codigoDe(d.tipo, intento);
  const numero = d.pedido.replace(/\D/g, '').slice(0, 12);
  const orden = numero ? await ordenDe(numero, d.contacto) : null;
  const pedido = !d.pedido.trim() ? 'No lo indicó' : orden ? `${orden.name} (verificado)` : `${d.pedido} (no coincide con el contacto: verificar)`;

  const fields = Object.entries({
    codigo, tipo: TIPOS[d.tipo], estado: 'Nueva', fecha: new Date().toISOString(), pedido, nombre: d.nombre, contacto: d.contacto, mensaje: d.mensaje,
  }).filter(([, v]) => v).map(([key, value]) => ({ key, value }));
  const r = await admin<{ metaobjectByHandle: { id: string } | null }>(
    'query($h: MetaobjectHandleInput!) { metaobjectByHandle(handle: $h) { id } }', { h: { type: 'samaco_solicitud', handle: codigo.toLowerCase() } });
  if (r.metaobjectByHandle) return codigo; // Reenvío del mismo formulario.
  const { metaobjectUpsert: m } = await admin(
    'mutation($h: MetaobjectHandleInput!, $m: MetaobjectUpsertInput!) { metaobjectUpsert(handle: $h, metaobject: $m) { userErrors { message } } }',
    { h: { type: 'samaco_solicitud', handle: codigo.toLowerCase() }, m: { fields } });
  if (m.userErrors.length) throw new Error(m.userErrors.map((e: { message: string }) => e.message).join('; '));

  // Desde acá la solicitud ya está registrada: lo que falle no le impide al cliente recibir su código.
  if (orden) await anotarEnPedido(orden, `${codigo} · ${TIPOS[d.tipo]}`, d.tipo).catch((e) => console.error('[postventa] pedido', (e as Error).message));
  if (correoListo()) {
    const avisos = [enviar({ para: process.env.GMAIL_USUARIO!, ...mailSolicitudInterna({ codigo, tipo: TIPOS[d.tipo], pedido, nombre: d.nombre, contacto: d.contacto, mensaje: d.mensaje }) })];
    // Solo a quien compró: así nadie usa el formulario para mandarle mails a otra persona.
    if (orden && d.contacto.includes('@')) avisos.push(enviar({ para: d.contacto.trim(), ...mailSolicitud({ codigo, tipo: TIPOS[d.tipo], pedido: orden.name, nombre: d.nombre }) }));
    for (const a of await Promise.allSettled(avisos)) if (a.status === 'rejected') console.error('[postventa] mail', (a.reason as Error).message);
  }
  return codigo;
}

async function anotarEnPedido(o: Orden, texto: string, tipo: string) {
  const previas = o.postventa ? JSON.parse(o.postventa.value) as string[] : [];
  const r = await admin(
    `mutation($m: [MetafieldsSetInput!]!, $id: ID!, $t: [String!]!) {
      metafieldsSet(metafields: $m) { userErrors { message } }
      tagsAdd(id: $id, tags: $t) { userErrors { message } }
    }`,
    { id: o.id, t: ['postventa', ...(tipo === 'arrepentimiento' ? ['arrepentimiento'] : [])],
      m: [{ ownerId: o.id, namespace: 'samaco', key: 'postventa', type: 'list.single_line_text_field', value: JSON.stringify([...previas, texto].slice(-20)) }] });
  const err = [...r.metafieldsSet.userErrors, ...r.tagsAdd.userErrors];
  if (err.length) throw new Error(err.map((e: { message: string }) => e.message).join('; '));
}
