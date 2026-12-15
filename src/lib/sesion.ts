// Sesión de clientes del sitio: ingreso con código por email de Shopify (Customer Account API, OAuth con PKCE), sin contraseña.
// La usan la cuenta del cliente (/cuenta: compras y favoritos) y el Círculo de Profesionales. El token queda en este
// navegador y viaja a las funciones de api/, que lo validan contra Shopify.
// Shopify vuelve siempre a /CPS/acceso (la única dirección registrada); `destino` dice a dónde seguir después.

const SHOP_ID = import.meta.env.VITE_SHOPIFY_SHOP_ID as string;
const CLIENT_ID = import.meta.env.VITE_SHOPIFY_CUSTOMER_ACCOUNT_CLIENT_ID as string;
const AUTH = `https://shopify.com/authentication/${SHOP_ID}`;
const redirectUri = () => `${location.origin}/CPS/acceso`;

export const cuentasDisponibles = Boolean(SHOP_ID && CLIENT_ID);

const KEY_TOKENS = 'samaco_cps_tokens';
const KEY_PKCE = 'samaco_cps_pkce';
const KEY_DESTINO = 'samaco_login_destino';
const KEY_SALIDA = 'samaco_logout';
/** Copia local de los favoritos, y marca de que ya están en la cuenta (ver cuenta/favoritos.ts). */
export const KEY_FAVS = 'samaco_favs';
export const KEY_FAVS_DE_CUENTA = 'samaco_favs_cuenta';
/** Se dispara en window al ingresar. */
export const EVENTO_SESION = 'samaco:sesion';

interface Tokens { access: string; refresh?: string; idToken?: string; vence: number }

const leerTokens = (): Tokens | null => {
  try { return JSON.parse(localStorage.getItem(KEY_TOKENS) ?? 'null'); } catch { return null; }
};
const guardarTokens = (t: Tokens | null) => {
  try { t ? localStorage.setItem(KEY_TOKENS, JSON.stringify(t)) : localStorage.removeItem(KEY_TOKENS); } catch { /* storage bloqueado */ }
};

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const aleatorio = (n = 32) => base64url(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async (s: string) => base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));

async function pedirToken(params: Record<string, string>): Promise<Tokens | null> {
  const res = await fetch(`${AUTH}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...params }),
  });
  if (!res.ok) return null;
  const j = await res.json() as { access_token: string; refresh_token?: string; id_token?: string; expires_in: number };
  const anterior = leerTokens();
  return {
    access: j.access_token,
    refresh: j.refresh_token ?? anterior?.refresh,
    idToken: j.id_token ?? anterior?.idToken,
    vence: Date.now() + (j.expires_in - 60) * 1000,
  };
}

/** Hay un ingreso guardado en este navegador (puede estar vencido: lo confirma el servidor). */
export const haySesion = () => leerTokens() !== null;
export const olvidarSesion = () => guardarTokens(null);

// Varias partes de la página piden el token a la vez al cargar: si venció, se renueva una sola vez.
let renovando: Promise<Tokens | null> | null = null;

/** Token vigente (lo renueva si venció). null si no hay sesión. */
export async function token(): Promise<string | null> {
  const t = leerTokens();
  if (!t) return null;
  if (t.vence > Date.now()) return t.access;
  renovando ??= (t.refresh ? pedirToken({ grant_type: 'refresh_token', refresh_token: t.refresh }) : Promise.resolve(null))
    .then((nuevo) => { guardarTokens(nuevo); return nuevo; })
    .finally(() => { renovando = null; });
  return (await renovando)?.access ?? null;
}

/** Pedido a una función de api/ con la sesión del cliente. */
export async function api<T>(ruta: string, init: RequestInit = {}): Promise<{ status: number; body: T }> {
  const t = await token();
  const res = await fetch(ruta, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}), ...init.headers },
  });
  return { status: res.status, body: await res.json().catch(() => ({})) as T };
}

/** Va a la página de Shopify que manda el código por email. Sin `destino` sigue en el Círculo. */
export async function iniciarLogin(email: string, destino?: string): Promise<void> {
  const verifier = aleatorio(48);
  const state = aleatorio(16);
  sessionStorage.setItem(KEY_PKCE, JSON.stringify({ verifier, state }));
  destino ? sessionStorage.setItem(KEY_DESTINO, destino) : sessionStorage.removeItem(KEY_DESTINO);
  const url = new URL(`${AUTH}/oauth/authorize`);
  url.search = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    redirect_uri: redirectUri(),
    scope: 'openid email customer-account-api:full',
    state,
    nonce: aleatorio(16),
    code_challenge: await sha256(verifier),
    code_challenge_method: 'S256',
    ...(email.trim() ? { login_hint: email.trim() } : {}),
    locale: 'es',
  }).toString();
  location.assign(url.toString());
}

/** A dónde seguir al volver del login (null = flujo del Círculo). */
export const destinoLogin = (): string | null => {
  try { return sessionStorage.getItem(KEY_DESTINO); } catch { return null; }
};
export const borrarDestino = () => { try { sessionStorage.removeItem(KEY_DESTINO); } catch { /* storage bloqueado */ } };

/** Vuelta del login (/CPS/acceso?code=…). Devuelve el mensaje de error o null si entró. */
export async function completarLogin(params: URLSearchParams): Promise<string | null> {
  let pkce: { verifier: string; state: string } | null = null;
  try { pkce = JSON.parse(sessionStorage.getItem(KEY_PKCE) ?? 'null'); } catch { /* noop */ }
  sessionStorage.removeItem(KEY_PKCE);
  const code = params.get('code');
  if (!code || !pkce || params.get('state') !== pkce.state) return 'El ingreso se interrumpió o venció. Probá de nuevo.';
  const t = await pedirToken({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(), code_verifier: pkce.verifier });
  if (!t) return 'Shopify no confirmó el ingreso. Probá de nuevo.';
  guardarTokens(t);
  window.dispatchEvent(new Event(EVENTO_SESION));
  return null;
}

/** Cierra la sesión acá y en Shopify (si no, el próximo ingreso entra sin pedir código). */
export function cerrarSesion(volver: 'inicio' | 'circulo' = 'inicio'): void {
  const t = leerTokens();
  guardarTokens(null);
  // Los favoritos quedan en la cuenta: no se dejan (ni ellos ni los datos de compra) a la vista en este navegador.
  try { localStorage.removeItem(KEY_FAVS); localStorage.removeItem(KEY_FAVS_DE_CUENTA); sessionStorage.removeItem('samaco_cliente'); } catch { /* storage bloqueado */ }
  if (!t?.idToken) { location.assign(volver === 'circulo' ? '/CPS' : '/'); return; }
  // Shopify vuelve a /CPS (dirección registrada); App lo manda al inicio con saliendo().
  if (volver === 'inicio') try { sessionStorage.setItem(KEY_SALIDA, '1'); } catch { /* storage bloqueado */ }
  const url = new URL(`${AUTH}/logout`);
  url.search = new URLSearchParams({ id_token_hint: t.idToken, post_logout_redirect_uri: `${location.origin}/CPS` }).toString();
  location.assign(url.toString());
}

/** true una sola vez, al volver de cerrar sesión. */
export function saliendo(): boolean {
  try {
    const s = sessionStorage.getItem(KEY_SALIDA) !== null;
    sessionStorage.removeItem(KEY_SALIDA);
    return s;
  } catch { return false; }
}
