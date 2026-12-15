// Comprobantes de transferencia: el archivo va a Shopify → Contenido → Archivos y queda vinculado al pedido
// en el metafield `samaco.comprobante` (se ve en la ficha del pedido; definición en scripts/pedidos-setup.mjs).
// Necesita los permisos read_files y write_files. El pedido suma el tag `comprobante` para poder filtrarlo.
import { randomUUID } from 'node:crypto';
import { admin } from './shopify.js';

/** Vercel corta los pedidos de más de 4,5 MB. */
export const MAX_BYTES = 4_000_000;
const MAX_POR_PEDIDO = 5;

/** Tipo real según el contenido: no se confía en el nombre ni en lo que declara el navegador. */
export function tipoDe(b: Uint8Array): { ext: string; mime: string } | null {
  const txt = (desde: number, hasta: number) => String.fromCharCode(...b.subarray(desde, hasta));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (b[0] === 0x89 && txt(1, 4) === 'PNG') return { ext: 'png', mime: 'image/png' };
  if (txt(0, 4) === 'RIFF' && txt(8, 12) === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  if (txt(0, 5) === '%PDF-') return { ext: 'pdf', mime: 'application/pdf' };
  return null;
}

type Errores = { message: string }[];
const revisar = (que: string, e: Errores) => { if (e.length) throw new Error(`${que}: ${e.map((x) => x.message).join('; ')}`); };

type Resultado = 'ok' | 'sin-pedido' | 'no-corresponde' | 'demasiados';

/** Guarda el comprobante en un pedido por transferencia, sin pagar, de ese cliente. */
export async function guardarComprobante(clienteId: string, numero: string, archivo: Uint8Array<ArrayBuffer>, tipo: { ext: string; mime: string }): Promise<Resultado> {
  // El pedido se busca entre los del cliente: nadie puede cargar archivos en un pedido ajeno.
  const { customer } = await admin<{ customer: { orders: { nodes: {
    id: string; name: string; tags: string[]; cancelledAt: string | null; displayFinancialStatus: string | null; comprobante: { value: string } | null;
  }[] } } | null }>(
    `query($id: ID!) { customer(id: $id) { orders(first: 25, reverse: true, sortKey: CREATED_AT) { nodes {
      id name tags cancelledAt displayFinancialStatus comprobante: metafield(namespace: "samaco", key: "comprobante") { value }
    } } } }`, { id: clienteId });
  const o = customer?.orders.nodes.find((x) => x.name === `#${numero}`);
  if (!o) return 'sin-pedido';
  if (!o.tags.includes('transferencia') || o.cancelledAt || o.displayFinancialStatus !== 'PENDING') return 'no-corresponde';
  const previos = o.comprobante ? JSON.parse(o.comprobante.value) as string[] : [];
  if (previos.length >= MAX_POR_PEDIDO) return 'demasiados';

  // El nombre lleva un código al azar: la dirección del archivo no se puede adivinar.
  const filename = `comprobante-${numero}-${randomUUID()}.${tipo.ext}`;
  const { stagedUploadsCreate: s } = await admin(
    `mutation($i: [StagedUploadInput!]!) { stagedUploadsCreate(input: $i) { stagedTargets { url resourceUrl parameters { name value } } userErrors { message } } }`,
    { i: [{ resource: 'FILE', filename, mimeType: tipo.mime, httpMethod: 'POST', fileSize: String(archivo.length) }] });
  revisar('subida', s.userErrors);
  const destino = s.stagedTargets[0] as { url: string; resourceUrl: string; parameters: { name: string; value: string }[] };
  const form = new FormData();
  for (const p of destino.parameters) form.append(p.name, p.value);
  form.append('file', new Blob([archivo], { type: tipo.mime }), filename);
  const subida = await fetch(destino.url, { method: 'POST', body: form });
  if (!subida.ok) throw new Error(`subida rechazada (${subida.status})`);

  const { fileCreate: f } = await admin(
    `mutation($f: [FileCreateInput!]!) { fileCreate(files: $f) { files { id } userErrors { message } } }`,
    { f: [{ originalSource: destino.resourceUrl, filename, alt: `Comprobante del pedido #${numero}`, contentType: tipo.ext === 'pdf' ? 'FILE' : 'IMAGE' }] });
  revisar('archivo', f.userErrors);

  const r = await admin(
    `mutation($m: [MetafieldsSetInput!]!, $id: ID!) {
      metafieldsSet(metafields: $m) { userErrors { message } }
      tagsAdd(id: $id, tags: ["comprobante"]) { userErrors { message } }
    }`,
    { id: o.id, m: [
      { ownerId: o.id, namespace: 'samaco', key: 'comprobante', type: 'list.file_reference', value: JSON.stringify([...previos, f.files[0].id]) },
      { ownerId: o.id, namespace: 'samaco', key: 'comprobante_fecha', type: 'date_time', value: new Date().toISOString() },
    ] });
  revisar('pedido', [...r.metafieldsSet.userErrors, ...r.tagsAdd.userErrors]);
  return 'ok';
}
