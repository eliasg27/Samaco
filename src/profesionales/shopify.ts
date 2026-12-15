import { ProfesionalesService } from './service';
import { api, cerrarSesion, completarLogin, haySesion, iniciarLogin, olvidarSesion, token } from '../lib/sesion';
import { mockProfesionales } from './mock';
import { Profesional, RegistroInput, ResultadoAuth, ResultadoIngreso, ResultadoRegistro } from './types';

/**
 * Provider real del Círculo:
 *  - Alta y perfil → funciones de Vercel en api/cps/ (crean y leen el cliente de Shopify con la Admin API).
 *  - Ingreso → login sin contraseña de Shopify (Customer Account API, OAuth con PKCE): Shopify le manda
 *    un código por email y vuelve a /CPS/acceso. El token queda en este navegador y viaja a api/cps/perfil,
 *    que lo valida contra Shopify.
 *  - Eventos, descuentos, beneficios y estudios siguen saliendo de mock-data.ts hasta cargarlos en Shopify.
 */

/** Solicitud de alta esperando que la persona confirme su email con el código. */
const KEY_REGISTRO = 'samaco_cps_registro';

async function perfil(): Promise<ResultadoAuth> {
  const r = await api<Profesional & { error?: string; email?: string }>('/api/cps/perfil');
  if (r.status === 200) return { ok: true, profesional: r.body };
  if (r.status === 404 && r.body.error === 'no-registrado') {
    return { ok: false, codigo: 'no-registrado', email: r.body.email, error: 'Todavía no tenemos una solicitud al Círculo con ese email.' };
  }
  if (r.status === 401) olvidarSesion();
  return { ok: false, error: 'No pudimos cargar tu perfil. Probá de nuevo.' };
}

async function guardarCambios(cambios: Partial<Profesional>): Promise<Profesional> {
  const r = await api<Profesional>('/api/cps/perfil', { method: 'PATCH', body: JSON.stringify(cambios) });
  if (r.status !== 200) throw new Error('No se pudieron guardar los cambios');
  return r.body;
}

/** Envía la solicitud con la sesión iniciada (el servidor usa el email que confirmó Shopify). */
async function enviarRegistro(input: RegistroInput): Promise<ResultadoRegistro> {
  try {
    const r = await api<{ ok?: boolean; error?: string }>('/api/cps/registro', { method: 'POST', body: JSON.stringify(input) });
    return r.body.ok ? { ok: true } : { ok: false, error: r.body.error ?? 'No pudimos enviar tu solicitud.' };
  } catch {
    return { ok: false, error: 'No pudimos conectarnos. Revisá tu conexión y probá de nuevo.' };
  }
}

export const shopifyProfesionales: ProfesionalesService = {
  async registrar(input: RegistroInput): Promise<ResultadoRegistro> {
    // Con sesión iniciada se envía directo; si no, primero se confirma el email con el código de Shopify
    // y la solicitud sale al volver (completarIngreso).
    if (await token()) {
      const r = await enviarRegistro(input);
      if ('error' in r) return r;
      const p = await perfil();
      return p.ok ? { ok: true, profesional: p.profesional } : { ok: true };
    }
    try { sessionStorage.setItem(KEY_REGISTRO, JSON.stringify(input)); } catch { /* storage bloqueado */ }
    await shopifyProfesionales.ingresar(input.email);
    return { ok: true, redirigiendo: true };
  },

  async ingresar(email): Promise<ResultadoIngreso> {
    await iniciarLogin(email);
    return { ok: true, redirigiendo: true };
  },

  async completarIngreso(params) {
    const error = await completarLogin(params);
    if (error) return { ok: false, error };

    // Venía de completar el alta: con el email ya confirmado, se envía la solicitud.
    let pendiente: RegistroInput | null = null;
    try { pendiente = JSON.parse(sessionStorage.getItem(KEY_REGISTRO) ?? 'null'); } catch { /* noop */ }
    sessionStorage.removeItem(KEY_REGISTRO);
    if (pendiente) {
      const r = await enviarRegistro(pendiente);
      if ('error' in r) return { ok: false, error: r.error };
    }
    return perfil();
  },

  async salir() { cerrarSesion('circulo'); },

  async sesionActual() {
    if (!haySesion()) return null;
    const r = await perfil();
    return r.ok ? r.profesional : null;
  },

  actualizarPerfil: (_id, cambios) => guardarCambios(cambios),

  async inscribirEvento(_id, eventoId) {
    const actual = await perfil();
    if (!actual.ok) throw new Error('Sin sesión');
    if (actual.profesional.eventosInscriptos.includes(eventoId)) return actual.profesional;
    return guardarCambios({ eventosInscriptos: [...actual.profesional.eventosInscriptos, eventoId] });
  },

  async cancelarInscripcion(_id, eventoId) {
    const actual = await perfil();
    if (!actual.ok) throw new Error('Sin sesión');
    return guardarCambios({ eventosInscriptos: actual.profesional.eventosInscriptos.filter(e => e !== eventoId) });
  },

  async getDirectorio() {
    const r = await api<Awaited<ReturnType<ProfesionalesService['getDirectorio']>>>('/api/cps/directorio');
    return r.status === 200 && Array.isArray(r.body) ? r.body : [];
  },

  // Contenido editorial: todavía de ejemplo (mock-data.ts).
  getEventos: (sede) => mockProfesionales.getEventos(sede),
  getEvento: (id) => mockProfesionales.getEvento(id),
  getDescuentos: () => mockProfesionales.getDescuentos(),
  getBeneficios: () => mockProfesionales.getBeneficios(),
  getEstudios: () => mockProfesionales.getEstudios(),
};
