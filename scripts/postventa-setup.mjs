// Crea en Shopify el metaobjeto "Solicitud de postventa" y el campo "Postventa" del pedido. Idempotente.
// Uso: node --env-file=.env.local scripts/postventa-setup.mjs
import { admin } from './shopify-admin.mjs';

const opciones = (l) => [{ name: 'choices', value: JSON.stringify(l) }];
// Tienen que coincidir con TIPOS en src/postventa/tipos.ts.
const TIPOS = ['Me arrepentí de la compra', 'Llegó roto, fallado o equivocado', 'Faltó algo en la entrega', 'Quiero cambiar un producto', 'Garantía', 'Factura o datos de facturación', 'Otra consulta'];
const texto = 'single_line_text_field';

const { def, campos } = await admin(`{
  def: metaobjectDefinitionByType(type: "samaco_solicitud") { id }
  campos: metafieldDefinitions(first: 50, ownerType: ORDER, namespace: "samaco") { nodes { key } }
}`);
if (def) console.log('= samaco_solicitud');
else {
  const { metaobjectDefinitionCreate: r } = await admin(
    'mutation($d: MetaobjectDefinitionCreateInput!) { metaobjectDefinitionCreate(definition: $d) { userErrors { field message } } }',
    { d: {
      type: 'samaco_solicitud', name: 'Solicitud de postventa', displayNameKey: 'codigo', access: { storefront: 'NONE' },
      description: 'Pedidos de ayuda y arrepentimiento que llegan desde la web.',
      fieldDefinitions: [
        { key: 'codigo', name: 'Código', type: texto, required: true },
        { key: 'estado', name: 'Estado', type: texto, validations: opciones(['Nueva', 'En curso', 'Resuelta']) },
        { key: 'tipo', name: 'Motivo', type: texto, validations: opciones(TIPOS) },
        { key: 'fecha', name: 'Fecha', type: 'date_time' },
        { key: 'pedido', name: 'Pedido', type: texto },
        { key: 'nombre', name: 'Nombre', type: texto },
        { key: 'contacto', name: 'Email o teléfono', type: texto },
        { key: 'mensaje', name: 'Mensaje', type: 'multi_line_text_field' },
        { key: 'notas', name: 'Notas internas', type: 'multi_line_text_field' },
      ],
    } });
  if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
  console.log('+ samaco_solicitud');
}
if (campos.nodes.some((c) => c.key === 'postventa')) console.log('= samaco.postventa');
else {
  const { metafieldDefinitionCreate: r } = await admin(
    'mutation($d: MetafieldDefinitionInput!) { metafieldDefinitionCreate(definition: $d) { userErrors { message } } }',
    { d: { namespace: 'samaco', key: 'postventa', name: 'Postventa (solicitudes del cliente)', type: 'list.single_line_text_field', ownerType: 'ORDER', pin: true } });
  if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
  console.log('+ samaco.postventa');
}
