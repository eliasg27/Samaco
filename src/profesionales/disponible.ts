/**
 * Qué secciones del Círculo ya tienen datos reales. En `false` se muestran como "Próximamente" y los datos de
 * ejemplo (mock-data.ts) no aparecen en ningún lado. Pasar a `true` recién cuando estén cargados los reales.
 * Lo usan el sitio y la API (api/html.ts, api/cps/perfil.ts).
 */
export const DISPONIBLE: Record<'eventos' | 'descuentos' | 'red', boolean> = {
  eventos: false,
  descuentos: false,
  /** Estudios y directorio de profesionales. */
  red: false,
};
