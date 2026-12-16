// POST /api/checkout/envio — opciones y costo de envío para una dirección, según las tarifas de Shopify.
import { respuesta } from '../_lib/shopify.js';
import { cotizarEnvio } from '../_lib/envio.js';
import { excedido, ipDe } from '../_lib/limite.js';
import { cotizable, DIRECCION_VACIA, entregaEnZona, FUERA_DE_ZONA, type Direccion } from '../../src/lib/entrega.js';

export async function POST(request: Request) {
  if (excedido(`envio:${ipDe(request)}`, 40, 15 * 60_000)) return respuesta(429, { ok: false, error: 'Demasiadas consultas. Probá en unos minutos.' });
  let input: { lineas?: { variantId?: string; cantidad?: number }[]; direccion?: Partial<Direccion> };
  try { input = await request.json(); } catch { return respuesta(400, { ok: false, error: 'Datos inválidos.' }); }
  const lineas = (input.lineas ?? []).filter((l): l is { variantId: string; cantidad: number } =>
    !!l.variantId?.startsWith('gid://shopify/ProductVariant/') && Number.isInteger(l.cantidad) && l.cantidad! > 0 && l.cantidad! <= 999);
  const direccion = Object.fromEntries(Object.keys(DIRECCION_VACIA).map((k) => [k, String(input.direccion?.[k as keyof Direccion] ?? '').slice(0, 120)])) as unknown as Direccion;
  if (direccion.codigoPostal.trim() && !entregaEnZona(direccion)) return respuesta(400, { ok: false, error: FUERA_DE_ZONA });
  if (!lineas.length || lineas.length > 20 || !cotizable(direccion)) return respuesta(400, { ok: false, error: 'Completá departamento, localidad y código postal.' });
  try {
    return respuesta(200, { ok: true, opciones: await cotizarEnvio(lineas, direccion) });
  } catch (e) {
    console.error('[checkout/envio]', (e as Error).message);
    return respuesta(502, { ok: false, error: 'No pudimos calcular el envío. Probá de nuevo.' });
  }
}
