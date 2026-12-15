// Ventana de Mobbex sobre la página (modo embebido): https://mobbex.dev/integracion-embebida
// Los datos de la tarjeta los carga el cliente dentro de Mobbex; nunca pasan por este sitio.
const SDK = 'https://api.mobbex.com/p/embed/1.2.0/lib.js';

interface MobbexEmbed {
  init(o: {
    onResult?: () => void;
    onClose?: (cancelado: boolean) => void; onError?: (e: unknown) => void; onOpen?: () => void;
  }): { open(o: { type: 'checkout'; id: string }): void };
  close(): void;
}
declare global { interface Window { MobbexEmbed?: MobbexEmbed } }

let carga: Promise<void> | null = null;
function cargarSdk(): Promise<void> {
  if (window.MobbexEmbed) return Promise.resolve();
  carga ??= new Promise<void>((ok, mal) => {
    const s = document.createElement('script');
    s.src = SDK;
    s.async = true;
    s.onload = () => (window.MobbexEmbed ? ok() : mal(new Error('SDK de Mobbex incompleto')));
    s.onerror = () => mal(new Error('No cargó el SDK de Mobbex'));
    document.body.appendChild(s);
  }).catch((e) => { carga = null; throw e; });
  return carga;
}

/**
 * Abre la ventana y resuelve al cerrarse. No dice si se pagó (onClose avisa siempre "cancelado" en el SDK 1.2.0):
 * quien llama tiene que preguntarlo al servidor, que lo consulta con Mobbex.
 * Si el SDK no carga (bloqueador, red), va a la página de Mobbex, que vuelve sola a /pagar/resultado.
 */
export async function abrirMobbex(id: string, url: string): Promise<void> {
  try { await cargarSdk(); } catch {
    window.location.href = url;
    return new Promise(() => {});
  }
  // La librería dibuja la ventana dentro de este contenedor.
  if (!document.getElementById('mbbx-container')) {
    const div = document.createElement('div');
    div.id = 'mbbx-container';
    document.body.appendChild(div);
  }
  return new Promise((resolver, rechazar) => {
    window.MobbexEmbed!.init({
      onResult: () => window.MobbexEmbed!.close(),
      onClose: () => resolver(),
      onError: () => rechazar(new Error('No pudimos abrir la ventana de pago. Probá de nuevo.')),
    }).open({ type: 'checkout', id });
  });
}
