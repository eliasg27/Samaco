// Vista previa de los mails que manda el sitio, con datos de ejemplo → emails/sitio/*.html. Uso: node scripts/mails-vista.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const m = await vite.ssrLoadModule('/api/_lib/plantillas.ts');
const urlBaja = `${m.SITIO}/api/correo?baja=ejemplo`;
const producto = (nombre, precio, cantidad) => ({ nombre, precio, cantidad, imagen: `${m.SITIO}/icon-192.png`, url: `${m.SITIO}/categorias` });
const carrito = { nombre: 'María', productos: [producto('Inodoro Largo Ferrum Andina Blanco', 142531, '1 unidad'), producto('Porcelanato Manhattan Dark 60x60', 152000, '4 cajas')], contado: 250351, urlCarrito: `${m.SITIO}/?carrito`, urlBaja };
const mails = {
  'carrito-1': m.mailCarrito({ ...carrito, segundo: false }),
  'carrito-2': m.mailCarrito({ ...carrito, segundo: true }),
  opinion: m.mailOpinion({ nombre: 'María', pedido: '#1050', urlResena: m.SITIO, urlBaja }),
  'te-extranamos': m.mailExtranamos({ nombre: 'María', productos: carrito.productos, urlBaja }),
};
mkdirSync('emails/sitio', { recursive: true });
for (const [n, c] of Object.entries(mails)) { writeFileSync(`emails/sitio/${n}.html`, c.html); console.log(`${n}: ${c.asunto}`); }
await vite.close();
