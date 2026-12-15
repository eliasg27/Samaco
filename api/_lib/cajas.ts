// m² por caja de las variantes que se venden por caja (cerámicos y porcelanatos). Ver src/lib/caja.ts.
import { admin } from './shopify.js';
import { m2PorCaja } from '../../src/lib/caja.js';

export async function m2DeVariantes(ids: string[]): Promise<Map<string, number>> {
  const { nodes } = await admin<{ nodes: ({ id: string; product: { title: string; caja: { value: string } | null } } | null)[] }>(
    `query($ids: [ID!]!) { nodes(ids: $ids) { ... on ProductVariant { id product { title caja: metafield(namespace: "samaco", key: "m2_por_caja") { value } } } } }`, { ids });
  const r = new Map<string, number>();
  for (const v of nodes) {
    const m2 = v?.product && m2PorCaja(v.product.title, v.product.caja?.value);
    if (v && m2) r.set(v.id, m2);
  }
  return r;
}
