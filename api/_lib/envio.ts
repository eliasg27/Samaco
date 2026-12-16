// Costo de envío: se le pregunta a Shopify armando un carrito con la dirección (Storefront API). Así valen las mismas
// zonas y tarifas que se cargan en Shopify → Configuración → Envío y entrega, sin repetirlas en el código.
import { m2DeVariantes } from './cajas.js';
import { calleYNumero, codigoProvincia, type Direccion, type OpcionEnvio } from '../../src/lib/entrega.js';

/** Nombres que Shopify trae en inglés si no se cambian en la configuración. */
const TITULOS: Record<string, string> = { 'Local Delivery': 'Entrega a domicilio de Samaco', 'Standard': 'Envío estándar', 'Estándar': 'Envío estándar' };

interface Opcion { code: string | null; title: string | null; deliveryMethodType: string; estimatedCost: { amount: string } }

/** Opciones para esa dirección, de menor a mayor costo. Vacío = Shopify no tiene tarifa para ese destino o ese monto. */
export async function cotizarEnvio(pedidas: { variantId: string; cantidad: number }[], d: Direccion): Promise<OpcionEnvio[]> {
  const dominio = process.env.SHOPIFY_STORE_DOMAIN ?? process.env.VITE_SHOPIFY_STORE_DOMAIN;
  const token = process.env.VITE_SHOPIFY_STOREFRONT_TOKEN;
  if (!dominio || !token) throw new Error('Faltan las variables de la Storefront API');
  // Los cerámicos tienen el precio por m²: se cotizan los m² (no las cajas) para que el monto del pedido sea el real.
  const m2 = await m2DeVariantes(pedidas.map((l) => l.variantId));
  const lineas = pedidas.map((l) => ({ ...l, cantidad: Math.max(1, Math.floor(l.cantidad * (m2.get(l.variantId) ?? 1))) }));
  const res = await fetch(`https://${dominio}/api/2026-10/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Storefront-Access-Token': token },
    body: JSON.stringify({
      query: `mutation($i: CartInput!) { cartCreate(input: $i) { userErrors { message }
        cart { deliveryGroups(first: 10) { nodes { deliveryOptions { code title deliveryMethodType estimatedCost { amount } } } } } } }`,
      variables: { i: {
        lines: lineas.map((l) => ({ merchandiseId: l.variantId, quantity: l.cantidad })),
        buyerIdentity: { countryCode: 'AR' },
        delivery: { addresses: [{ selected: true, address: { deliveryAddress: {
          address1: calleYNumero(d) || 'A confirmar', city: d.localidad.trim(), provinceCode: codigoProvincia(d.provincia), countryCode: 'AR', zip: d.codigoPostal.trim(),
        } } }] },
      } },
    }),
  });
  const json = await res.json().catch(() => ({})) as { errors?: unknown; data?: { cartCreate: { userErrors: { message: string }[]; cart: { deliveryGroups: { nodes: { deliveryOptions: Opcion[] }[] } } | null } } };
  const r = json.data?.cartCreate;
  if (!res.ok || json.errors || !r?.cart) throw new Error(`Cotización de envío: ${JSON.stringify(json.errors ?? r?.userErrors ?? res.status).slice(0, 300)}`);
  const grupos = r.cart.deliveryGroups.nodes;
  // Con más de un grupo (productos que salen de lugares distintos) habría que sumar un costo por grupo: no se ofrece solo.
  if (grupos.length !== 1) return [];
  const opciones = grupos[0].deliveryOptions
    .filter((o) => o.deliveryMethodType === 'SHIPPING' || o.deliveryMethodType === 'LOCAL')
    .map((o) => ({ codigo: `${o.deliveryMethodType}:${o.code ?? o.title ?? ''}`, titulo: TITULOS[o.title ?? ''] ?? o.title ?? 'Envío', costo: Number(o.estimatedCost.amount) }))
    // A igual costo primero el envío común: vale en toda la provincia. La entrega local de Shopify depende de los 10 km
    // alrededor de la sucursal y puede dejar de estar cuando se completa la calle.
    .sort((a, b) => a.costo - b.costo || Number(a.codigo.startsWith('LOCAL')) - Number(b.codigo.startsWith('LOCAL')));
  // Dos tarifas del mismo costo son la misma elección para el cliente: se muestra una.
  return opciones.filter((o, i) => opciones.findIndex((x) => x.costo === o.costo) === i);
}
