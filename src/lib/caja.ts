// Cerámicos y porcelanatos: PalJet manda el precio y el stock por m², pero se venden por caja entera.
// Los m² por caja salen del metafield `samaco.m2_por_caja` o, si está vacío, del nombre de PalJet: "… 60X120 (CJ2.16)".
// Lo usan el sitio y la API: el precio de la caja tiene que dar igual en los dos lados.

const EN_NOMBRE = /\s*\(?\bCJ\s*(\d+(?:[.,]\d+)?)\b\)?/i;

/** m² que trae cada caja, o undefined si el producto no se vende así. */
export function m2PorCaja(nombre: string, metafield?: string | null): number | undefined {
  const n = Number((metafield || EN_NOMBRE.exec(nombre)?.[1] || '').replace(',', '.'));
  return n >= 0.1 && n <= 10 ? n : undefined;
}

/** El nombre sin "(CJ2.16)": ese dato se muestra aparte. */
export const sinCaja = (nombre: string) => nombre.replace(EN_NOMBRE, '').trim();

/** Precio de una caja a partir del precio por m², en pesos enteros. */
export const precioCaja = (precioM2: number, m2: number) => Math.round(precioM2 * m2);

/** Cajas enteras para cubrir una superficie, sumando el % de desperdicio por cortes. */
export const cajasPara = (superficie: number, m2: number, desperdicio = 0) =>
  Math.max(1, Math.ceil((superficie * (1 + desperdicio / 100)) / m2 - 1e-9));

export const fmtM2 = (n: number) => `${n.toLocaleString('es-AR', { maximumFractionDigits: 2 })} m²`;
