// Favoritos guardados en la cuenta del cliente. En el navegador queda una copia para mostrarlos al instante.
import { useCallback, useEffect, useState } from 'react';
import { api, cuentasDisponibles, EVENTO_SESION, haySesion, KEY_FAVS, KEY_FAVS_DE_CUENTA, olvidarSesion } from '../lib/sesion';

/** Producto que se quiso guardar sin haber ingresado: se agrega al volver del login. */
const KEY_PENDIENTE = 'samaco_fav_pendiente';

function leerLocal(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(KEY_FAVS) ?? '[]')); } catch { return new Set(); }
}

const enviar = (cambio?: { agregar?: string[]; quitar?: string[] }) =>
  api<{ ids?: string[] }>('/api/cuenta/favoritos', cambio ? { method: 'POST', body: JSON.stringify(cambio) } : {});

/** `pedirIngreso` se llama cuando alguien sin sesión toca el corazón para guardar. */
export function useFavoritos(pedirIngreso: () => void) {
  const [favoritos, setFavoritos] = useState<Set<string>>(leerLocal);

  useEffect(() => { try { localStorage.setItem(KEY_FAVS, JSON.stringify([...favoritos])); } catch { /* storage bloqueado */ } }, [favoritos]);

  // Con sesión, manda la cuenta. La primera vez se suman los que ya estaban guardados en este navegador.
  useEffect(() => {
    const sincronizar = async () => {
      if (!haySesion()) return;
      const pendiente = sessionStorage.getItem(KEY_PENDIENTE);
      const propios = localStorage.getItem(KEY_FAVS_DE_CUENTA) ? [] : [...leerLocal()];
      const agregar = [...propios, ...(pendiente ? [pendiente] : [])];
      const r = await enviar(agregar.length ? { agregar } : undefined);
      if (r.status === 401) { olvidarSesion(); return; }
      if (r.status !== 200 || !r.body.ids) return;
      sessionStorage.removeItem(KEY_PENDIENTE);
      localStorage.setItem(KEY_FAVS_DE_CUENTA, '1');
      setFavoritos(new Set(r.body.ids));
    };
    const correr = () => { sincronizar().catch(() => { /* sin conexión: queda la copia local */ }); };
    correr();
    window.addEventListener(EVENTO_SESION, correr);
    return () => window.removeEventListener(EVENTO_SESION, correr);
  }, []);

  const alternar = useCallback((id: string) => {
    const guardar = !favoritos.has(id);
    const aplicar = (poner: boolean) => setFavoritos(prev => {
      const next = new Set(prev);
      poner ? next.add(id) : next.delete(id);
      return next;
    });
    if (!haySesion()) {
      if (guardar && cuentasDisponibles) {
        try { sessionStorage.setItem(KEY_PENDIENTE, id); } catch { /* storage bloqueado */ }
        pedirIngreso();
      } else aplicar(guardar);
      return;
    }
    aplicar(guardar);
    enviar(guardar ? { agregar: [id] } : { quitar: [id] })
      .then(r => {
        if (r.status === 200) return;
        aplicar(!guardar);
        if (r.status === 401) { olvidarSesion(); pedirIngreso(); }
      })
      .catch(() => aplicar(!guardar));
  }, [favoritos, pedirIngreso]);

  return { favoritos, alternar };
}
