// Suscribe el sitio a los avisos de Shopify: stock (api/_lib/stock.ts), pedido pagado y reembolso (api/_lib/analytics.ts). Idempotente.
//   node scripts/stock-setup.mjs            muestra qué hay
//   node scripts/stock-setup.mjs --aplicar  crea lo que falte
// Correrlo con el sitio ya publicado: los avisos van a la tienda en producción.
import { admin } from './shopify-admin.mjs';

const URL_AVISOS = 'https://www.samaco.com.ar/api/checkout/webhook';
const TEMAS = ['VARIANTS_OUT_OF_STOCK', 'VARIANTS_IN_STOCK', 'ORDERS_PAID', 'REFUNDS_CREATE'];

const { webhookSubscriptions } = await admin('{ webhookSubscriptions(first: 50) { nodes { topic uri } } }');
for (const topic of TEMAS) {
  if (webhookSubscriptions.nodes.some((w) => w.topic === topic && w.uri === URL_AVISOS)) { console.log('ya existe', topic); continue; }
  if (!process.argv.includes('--aplicar')) { console.log('falta', topic); continue; }
  const { webhookSubscriptionCreate: r } = await admin(
    `mutation($t: WebhookSubscriptionTopic!, $w: WebhookSubscriptionInput!) {
       webhookSubscriptionCreate(topic: $t, webhookSubscription: $w) { webhookSubscription { id } userErrors { message } }
     }`, { t: topic, w: { uri: URL_AVISOS } });
  console.log(r.userErrors.length ? 'ERROR' : 'creado', topic, r.userErrors.map((e) => e.message).join('; '));
}
