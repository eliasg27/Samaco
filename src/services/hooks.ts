import { useEffect, useState } from 'react';
import type { Marca } from '../lib/marcas';
import type { Relacionados } from '../lib/relacionados';
import { Category, Product } from '../types';
import { ProductFilter } from './commerce';
import { commerce } from './index';

export interface AsyncState<T> {
  data: T;
  loading: boolean;
  error: Error | null;
  /** `data` ya es de este pedido, pero todavía falta traer el resto (listados largos). */
  parcial?: boolean;
}

// Cache en memoria por sesión: evita volver a pedir lo mismo al navegar entre vistas.
const cache = new Map<string, unknown>();

function useCommerceQuery<T>(key: string | null, fetcher: (onParcial: (data: T) => void) => Promise<T>, initial: T): AsyncState<T> {
  const cached = key !== null && cache.has(key);
  const [state, setState] = useState<AsyncState<T>>({
    data: cached ? (cache.get(key!) as T) : initial,
    loading: key !== null && !cached,
    error: null,
  });

  useEffect(() => {
    if (key === null) { setState({ data: initial, loading: false, error: null }); return; }
    if (cache.has(key)) { setState({ data: cache.get(key) as T, loading: false, error: null }); return; }
    let cancelled = false;
    setState(s => ({ ...s, loading: true, error: null, parcial: false }));
    fetcher(data => { if (!cancelled) setState({ data, loading: true, error: null, parcial: true }); })
      .then(data => {
        cache.set(key, data);
        if (!cancelled) setState({ data, loading: false, error: null });
      })
      .catch((error: Error) => {
        console.error(`[commerce] ${key}`, error);
        // Si ya había llegado una parte, se deja esa.
        if (!cancelled) setState(s => ({ data: s.parcial ? s.data : initial, loading: false, error }));
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return state;
}

const EMPTY_PRODUCTS: Product[] = [];
const EMPTY_CATEGORIES: Category[] = [];
const EMPTY_MARCAS: Marca[] = [];
const SIN_RELACIONADOS: Relacionados = { complementos: [], similares: [] };

export const useCategories = () =>
  useCommerceQuery('categories', () => commerce.getCategories(), EMPTY_CATEGORIES);

/** `pedir: false` = todavía no hace falta (no se consulta). */
export const useMarcas = (pedir = true) =>
  useCommerceQuery(pedir ? 'marcas' : null, () => commerce.getMarcas(), EMPTY_MARCAS);

export const useProducts = (filter: ProductFilter = {}) =>
  useCommerceQuery(`products:${JSON.stringify(filter)}`, onParcial => commerce.getProducts(filter, onParcial), EMPTY_PRODUCTS);

export const useProductByHandle = (handle: string | undefined) =>
  useCommerceQuery<Product | null>(handle ? `handle:${handle}` : null, () => commerce.getProductByHandle(handle!), null);

export const useProductsByIds = (ids: string[]) =>
  useCommerceQuery(ids.length ? `ids:${ids.join(',')}` : null, () => commerce.getProductsByIds(ids), EMPTY_PRODUCTS);

export const useProductsBySkus = (skus: string[]) =>
  useCommerceQuery(skus.length ? `skus:${skus.join(',')}` : null, () => commerce.getProductsBySkus(skus), EMPTY_PRODUCTS);

/** Productos de la misma familia. De paso quedan en cache por handle: cambiar de color en la ficha es inmediato. */
export const useFamilia = (familia: string | undefined) =>
  useCommerceQuery(familia ? `familia:${familia}` : null, async () => {
    const lista = await commerce.getFamilia(familia!);
    lista.forEach(p => { if (p.handle) cache.set(`handle:${p.handle}`, p); });
    return lista;
  }, EMPTY_PRODUCTS);

export const useRelacionados = (product: Product) =>
  useCommerceQuery(`relacionados:${product.id}`, () => commerce.getRelacionados(product), SIN_RELACIONADOS);

/** Búsqueda con debounce; no consulta con menos de 2 caracteres. `limit: Infinity` = todos los resultados. */
export function useProductSearch(query: string, limit = 4, delayMs = 250) {
  const [debounced, setDebounced] = useState(query);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), delayMs);
    return () => clearTimeout(t);
  }, [query, delayMs]);
  const q = debounced.trim().toLowerCase();
  return useCommerceQuery(q.length >= 2 ? `search:${limit}:${q}` : null, onParcial => commerce.searchProducts(q, limit, onParcial), EMPTY_PRODUCTS);
}
