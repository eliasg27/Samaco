// Crea los campos del comprobante de transferencia y de la entrega (pedido) y de m² por caja (producto). Idempotente.
// Uso: node scripts/pedidos-setup.mjs
import { admin } from './shopify-admin.mjs';

const CAMPOS = [
  ['ORDER', 'comprobante', 'Comprobante de transferencia', 'list.file_reference'],
  ['ORDER', 'comprobante_fecha', 'Comprobante: fecha de carga', 'date_time'],
  // En los retiros Shopify no deja marcar "Entregado": se pone acá la fecha y el cliente lo ve en "Mis compras".
  ['ORDER', 'entregado', 'Entregado al cliente (fecha)', 'date'],
  // Solo para corregir: si está vacío, el dato sale del nombre de PalJet, "(CJ2.16)". El sitio lo lee por la Storefront API.
  ['PRODUCT', 'm2_por_caja', 'm² por caja (cerámicos)', 'number_decimal', { storefront: 'PUBLIC_READ' }],
];

const { o, p } = await admin(`{
  o: metafieldDefinitions(first: 50, ownerType: ORDER, namespace: "samaco") { nodes { key } }
  p: metafieldDefinitions(first: 50, ownerType: PRODUCT, namespace: "samaco") { nodes { key } }
}`);
const yaEstan = new Set([...o.nodes, ...p.nodes].map((n) => n.key));
for (const [ownerType, key, name, type, access] of CAMPOS) {
  if (yaEstan.has(key)) { console.log(`= samaco.${key}`); continue; }
  const r = await admin(
    `mutation($d: MetafieldDefinitionInput!) { metafieldDefinitionCreate(definition: $d) { createdDefinition { key } userErrors { message } } }`,
    { d: { namespace: 'samaco', key, name, type, ownerType, pin: true, ...(access ? { access } : {}) } });
  const err = r.metafieldDefinitionCreate.userErrors;
  console.log(err.length ? `! samaco.${key}: ${err.map((e) => e.message).join('; ')}` : `+ samaco.${key}`);
}
