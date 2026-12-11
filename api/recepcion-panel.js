// PANEL DEL NEGOCIO (Recepciones a Volumen, 1-dic-2026): lo que ve quien atiende el negocio (ej. la doctora).
// GET  ?c=<cliente>&k=<firma>&v=<vence>   → sus citas por confirmar, próximas y recados
// POST {c,k,v,accion,id}                   → confirmar | no_puedo | cancelar | recado_listo
// Se entra con el link que llega en cada aviso (firmado, vence a los 90 días; cada aviso trae uno nuevo).
// Muestra (?muestra=1): solo los datos de prueba, para enseñar el panel sin tocar nada real.
// Este repositorio es público: aquí no vive ningún dato del cliente.
const crypto = require('crypto');

function base(cliente) {
  let mapa = {};
  try { mapa = JSON.parse(process.env.RECEPCION_BASES || '{}'); } catch (e) { mapa = {}; }
  return /^[a-z0-9-]{2,40}$/.test(cliente || '') ? mapa[cliente] : null;
}
function firma(cliente, vence) {
  return crypto.createHmac('sha256', String(process.env.CF_D1_TOKEN || '') + ':panel-recepcion').update(cliente + ':' + vence).digest('hex').slice(0, 32);
}
function valida(cliente, k, v) {
  if (!/^\d{10}$/.test(String(v || '')) || Number(v) * 1000 < Date.now()) return false;
  const a = Buffer.from(String(k || '')), b = Buffer.from(firma(cliente, v));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// ---------- Entrar con Google (10-dic-2026) ----------
// Solo entran los correos de la lista del negocio (config 'panel' en SU base). Google confirma quién es; su aparato
// la recuerda 180 días con una galleta firmada. Quitar un correo de la lista le cierra la puerta en ese momento.
const DIAS_SESION = 180;
const nombreGalleta = (cliente) => 'moon_panel_' + cliente.replace(/-/g, '_');
const firmaSesion = (t) => crypto.createHmac('sha256', String(process.env.CF_D1_TOKEN || '') + ':sesion-panel').update(t).digest('base64url');
function crearSesion(cliente, correo) {
  const t = Buffer.from(JSON.stringify({ c: cliente, e: correo, x: Date.now() + DIAS_SESION * 864e5 })).toString('base64url');
  return t + '.' + firmaSesion(t);
}
function leerSesion(req, cliente) {
  const galletas = Object.fromEntries(String(req.headers.cookie || '').split(/;\s*/).filter(Boolean).map((x) => { const i = x.indexOf('='); return [x.slice(0, i), x.slice(i + 1)]; }));
  const v = galletas[nombreGalleta(cliente)] || '';
  const [t, f] = v.split('.');
  if (!t || !f) return null;
  const a = Buffer.from(f), b = Buffer.from(firmaSesion(t));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const s = JSON.parse(Buffer.from(t, 'base64url').toString()); return s.c === cliente && s.x > Date.now() ? s : null; } catch (e) { return null; }
}
let llavesGoogle = { hasta: 0, llaves: [] };
async function tokenDeGoogle(credencial) {   // revisa la firma de Google y regresa el correo verificado
  const [cab, dat, fir] = String(credencial || '').split('.');
  if (!cab || !dat || !fir) throw new Error('sin credencial');
  const h = JSON.parse(Buffer.from(cab, 'base64url').toString()), d = JSON.parse(Buffer.from(dat, 'base64url').toString());
  if (Date.now() > llavesGoogle.hasta) {
    const r = await fetch('https://www.googleapis.com/oauth2/v3/certs', { signal: AbortSignal.timeout(6000) });
    llavesGoogle = { hasta: Date.now() + 3600e3, llaves: (await r.json()).keys || [] };
  }
  const jwk = llavesGoogle.llaves.find((k) => k.kid === h.kid);
  if (!jwk || h.alg !== 'RS256') throw new Error('llave desconocida');
  const ok = crypto.createVerify('RSA-SHA256').update(cab + '.' + dat).verify(crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(fir, 'base64url'));
  if (!ok) throw new Error('firma');
  if (d.aud !== process.env.GOOGLE_PANEL_ID || !['accounts.google.com', 'https://accounts.google.com'].includes(d.iss) || d.exp * 1000 < Date.now() || !d.email_verified) throw new Error('token no válido');
  return String(d.email).toLowerCase();
}
async function correosDelPanel(bd) {
  const f = (await sql(bd, "SELECT valor FROM config WHERE clave = 'panel'")).filas[0];
  try { return ((f && JSON.parse(f.valor).correos) || []).map((x) => String(x).toLowerCase()); } catch (e) { return []; }
}
async function sesionValida(req, bd, cliente) {
  const s = leerSesion(req, cliente);
  return s && (await correosDelPanel(bd)).includes(s.e) ? s : null;
}

async function sql(bd, q, params) {
  const { CF_ACCOUNT_ID, CF_D1_TOKEN } = process.env;
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/d1/database/${bd}/query`, {
    method: 'POST', headers: { Authorization: `Bearer ${CF_D1_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sql: q, params: params || [] }), signal: AbortSignal.timeout(12000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.success) throw new Error('base ' + r.status);
  const x = (j.result && j.result[0]) || {};
  return { filas: x.results || [], cambios: (x.meta && x.meta.changes) || 0 };
}
function leer(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  return new Promise((ok) => {
    let s = '';
    req.on('data', (c) => { s += c; if (s.length > 4000) req.destroy(); });
    req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch (e) { ok({}); } });
    req.on('error', () => ok({}));
  });
}
function hoyLocal(zona) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
// Link nuevo de 90 días (lo usa api/recepcion.js en cada aviso).
function link(cliente) {
  const v = String(Math.floor(Date.now() / 1000) + 90 * 86400);
  return `https://moondigitalia.com/panel/${cliente}?k=${firma(cliente, v)}&v=${v}`;
}


// ---------- "Lo que te ahorró tu asistente" esta semana (desde el lunes, hora del negocio) ----------
function sumarDias(f, n) { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function lunesDe(f) { const w = new Date(f + 'T12:00:00Z').getUTCDay(); return sumarDias(f, -((w + 6) % 7)); }
function localDe(fecha, zona) {   // "AAAA-MM-DDTHH:MM" en la zona del negocio
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(fecha).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
function enHorario(cfg, local) {
  const f = local.slice(0, 10), h = local.slice(11, 16);
  if ((cfg.cierres || []).some(([a, b]) => f >= a && f <= b)) return false;
  const w = new Date(f + 'T12:00:00Z').getUTCDay() || 7;
  return ((cfg.horario || {})[String(w)] || []).some(([a, b]) => h >= a && h < b);
}
async function resumenSemana(bd, cfg, prueba, lunes) {
  const inicios = [];   // cuándo empezó cada plática (una por persona y día en WhatsApp; cada llamada cuenta)
  const ref = new Date(lunes + 'T12:00:00Z'), refLocal = localDe(ref, cfg.zona);
  const desfase = new Date(refLocal + ':00Z').getTime() - ref.getTime();   // cuánto va la zona adelante de UTC
  const desdeUTC = new Date(new Date(lunes + 'T00:00:00Z').getTime() - desfase).toISOString();
  const msgs = (await sql(bd, `SELECT telefono, MIN(creado) AS primero FROM mensajes WHERE quien = 'paciente' AND prueba = ? AND creado >= ?
    GROUP BY telefono, substr(creado, 1, 10)`, [prueba, desdeUTC]).catch(() => ({ filas: [] }))).filas;
  for (const m of msgs) { const l = localDe(new Date(m.primero), cfg.zona); if (l.slice(0, 10) >= lunes) inicios.push(l); }
  if (!prueba) {   // llamadas: las guarda ElevenLabs
    const wa = (await sql(bd, "SELECT valor FROM config WHERE clave = 'whatsapp'").catch(() => ({ filas: [] }))).filas[0];
    const agente = wa ? (JSON.parse(wa.valor).agente_id || '') : '';
    const llave = process.env.ELEVENLABS_LECTURA;
    if (agente && llave) {
      const desde = Math.floor(new Date(desdeUTC).getTime() / 1000);
      const r = await fetch(`https://api.elevenlabs.io/v1/convai/conversations?agent_id=${encodeURIComponent(agente)}&page_size=100&call_start_after_unix=${desde}`, { headers: { 'xi-api-key': llave }, signal: AbortSignal.timeout(6000) });
      const j = await r.json().catch(() => ({}));
      for (const c of j.conversations || []) {
        const l = localDe(new Date(c.start_time_unix_secs * 1000), cfg.zona);
        if (l.slice(0, 10) >= lunes && (c.call_duration_secs || 0) >= 5) inicios.push(l);
      }
    }
  }
  const nuevas = (await sql(bd, `SELECT COUNT(*) AS n FROM citas WHERE prueba = ? AND creado >= ? AND estado <> 'reemplazada' AND COALESCE(conversacion, '') <> 'panel'`, [prueba, desdeUTC])).filas[0].n;
  return { atendidas: inicios.length, fuera: inicios.filter((l) => !enHorario(cfg, l)).length, citas: nuevas };
}

// ---------- Pláticas: cada chat de WhatsApp (una por persona y día) y cada llamada ----------
async function correccionesDe(bd, prueba) {
  return (await sql(bd, 'SELECT ref, mensaje, texto, estado, respuesta FROM correcciones WHERE prueba = ? ORDER BY id DESC LIMIT 200', [prueba]).catch(() => ({ filas: [] }))).filas;
}
async function nombresPorTelefono(bd, prueba) {
  const m = {};
  for (const t of ['recados', 'citas']) {
    const f = (await sql(bd, `SELECT telefono, nombre FROM ${t} WHERE prueba = ? AND nombre IS NOT NULL AND nombre <> '' ORDER BY id`, [prueba]).catch(() => ({ filas: [] }))).filas;
    for (const x of f) if (x.telefono) m[String(x.telefono).slice(-10)] = x.nombre;
  }
  return m;
}
async function platicas(bd, cfg, prueba, d) {
  const correcciones = await correccionesDe(bd, prueba);
  if (d.vista === 'platica') {   // un chat completo
    const tel = String(d.tel || '').replace(/\D/g, '').slice(-13), dia = String(d.dia || '');
    if (!tel || !/^\d{4}-\d{2}-\d{2}$/.test(dia)) return { ok: false };
    const f = (await sql(bd, "SELECT quien, texto, creado FROM mensajes WHERE telefono = ? AND prueba = ? AND quien IN ('paciente','sofia','negocio') ORDER BY id LIMIT 400", [tel, prueba])).filas
      .filter((x) => localDe(new Date(x.creado), cfg.zona).slice(0, 10) === dia)
      .map((x) => ({ quien: x.quien, texto: x.texto, hora: localDe(new Date(x.creado), cfg.zona).slice(11, 16) }));
    const ref = tel + '|' + dia;
    return { ok: true, mensajes: f, correcciones: correcciones.filter((x) => x.ref === ref) };
  }
  if (d.vista === 'llamada') {   // una llamada completa (la guarda ElevenLabs)
    const id = String(d.id || '');
    if (prueba || !/^[A-Za-z0-9_-]{5,80}$/.test(id) || !process.env.ELEVENLABS_LECTURA) return { ok: false };
    const r = await fetch(`https://api.elevenlabs.io/v1/convai/conversations/${id}`, { headers: { 'xi-api-key': process.env.ELEVENLABS_LECTURA }, signal: AbortSignal.timeout(8000) });
    const j = await r.json().catch(() => ({}));
    const wa = JSON.parse(((await sql(bd, "SELECT valor FROM config WHERE clave = 'whatsapp'")).filas[0] || { valor: '{}' }).valor);
    if (!r.ok || j.agent_id !== wa.agente_id) return { ok: false };   // solo llamadas de SU asistente
    const mensajes = (j.transcript || []).filter((t) => t.message).map((t) => ({ quien: t.role === 'agent' ? 'sofia' : 'paciente', texto: t.message,
      hora: localDe(new Date((j.metadata.start_time_unix_secs + (t.time_in_call_secs || 0)) * 1000), cfg.zona).slice(11, 16) }));
    return { ok: true, mensajes, resumen: (j.analysis && j.analysis.transcript_summary) || '', correcciones: correcciones.filter((x) => x.ref === 'llamada|' + id) };
  }
  // la lista: últimos 30 días, la más nueva arriba
  const nombres = await nombresPorTelefono(bd, prueba);
  const desde = new Date(Date.now() - 30 * 864e5).toISOString();
  const f = (await sql(bd, `SELECT telefono, quien, texto, creado FROM mensajes WHERE prueba = ? AND creado >= ? AND quien IN ('paciente','sofia','negocio') ORDER BY id`, [prueba, desde])).filas;
  const grupos = {};
  for (const m of f) {
    const l = localDe(new Date(m.creado), cfg.zona), k = m.telefono + '|' + l.slice(0, 10);
    const g = grupos[k] || (grupos[k] = { canal: 'whatsapp', tel: m.telefono, dia: l.slice(0, 10), inicio: l, ultimo: l, primero: '', sofia: false, paciente: false });
    g.ultimo = l;
    if (m.quien === 'paciente') { g.paciente = true; if (!g.primero) g.primero = m.texto || ''; }
    if (m.quien === 'sofia') g.sofia = true;
  }
  const citasDia = (await sql(bd, `SELECT telefono, substr(creado, 1, 10) AS d FROM citas WHERE prueba = ? AND creado >= ? AND COALESCE(conversacion, '') <> 'panel'`, [prueba, desde])).filas;
  const recadosDia = (await sql(bd, `SELECT telefono, substr(creado, 1, 10) AS d FROM recados WHERE prueba = ? AND creado >= ?`, [prueba, desde])).filas;
  const lista = Object.values(grupos).filter((g) => g.paciente && (g.sofia || !prueba)).map((g) => {
    const t10 = String(g.tel).slice(-10);
    const fin = citasDia.some((c) => String(c.telefono).slice(-10) === t10 && c.d === g.dia) ? 'Cita apartada'
      : recadosDia.some((c) => String(c.telefono).slice(-10) === t10 && c.d === g.dia) ? 'Recado' : (g.sofia ? 'Solo informó' : 'Contestó tu equipo');
    return { canal: 'whatsapp', id: g.tel + '|' + g.dia, tel: g.tel, dia: g.dia, cuando: g.inicio, nombre: nombres[t10] || '', telefono: t10,
      resumen: String(g.primero).slice(0, 140), fin, corregida: correcciones.some((x) => x.ref === g.tel + '|' + g.dia) };
  });
  if (!prueba && process.env.ELEVENLABS_LECTURA) {
    const wa = JSON.parse(((await sql(bd, "SELECT valor FROM config WHERE clave = 'whatsapp'")).filas[0] || { valor: '{}' }).valor);
    if (wa.agente_id) {
      const r = await fetch(`https://api.elevenlabs.io/v1/convai/conversations?agent_id=${encodeURIComponent(wa.agente_id)}&page_size=50&call_start_after_unix=${Math.floor(Date.now() / 1000) - 30 * 86400}`,
        { headers: { 'xi-api-key': process.env.ELEVENLABS_LECTURA }, signal: AbortSignal.timeout(6000) }).catch(() => null);
      const j = r ? await r.json().catch(() => ({})) : {};
      for (const c of j.conversations || []) {
        if ((c.call_duration_secs || 0) < 5) continue;
        lista.push({ canal: 'llamada', id: c.conversation_id, cuando: localDe(new Date(c.start_time_unix_secs * 1000), cfg.zona), nombre: '', telefono: '',
          resumen: c.call_summary_title || 'Llamada de ' + Math.round(c.call_duration_secs / 60 || 1) + ' min', fin: '', corregida: correcciones.some((x) => x.ref === 'llamada|' + c.conversation_id) });
      }
    }
  }
  lista.sort((x, y) => (x.cuando < y.cuando ? 1 : -1));
  return { ok: true, platicas: lista.slice(0, 60) };
}

const TABLA_PACIENTES = `CREATE TABLE IF NOT EXISTS pacientes (telefono TEXT, prueba INTEGER DEFAULT 0, privada TEXT, asistente TEXT,
  cambiado TEXT, PRIMARY KEY (telefono, prueba))`;
const t10 = (t) => String(t || '').replace(/\D/g, '').slice(-10);
// Pacientes: todo lo que su asistente sabe de cada persona, junto. La llave es el teléfono (10 dígitos).
async function pacientes(bd, cfg, prueba, d) {
  await sql(bd, TABLA_PACIENTES);
  if (d.vista === 'paciente') {
    const tel = t10(d.tel);
    if (tel.length !== 10) return { ok: false };
    const citas = (await sql(bd, `SELECT id, inicio, tipo, nombre, motivo, notas, estado FROM citas WHERE prueba = ? AND substr(telefono, -10) = ? AND estado <> 'reemplazada' ORDER BY inicio DESC LIMIT 60`, [prueba, tel])).filas;
    const recados = (await sql(bd, `SELECT id, nombre, recado, urgente, estado, creado FROM recados WHERE prueba = ? AND substr(telefono, -10) = ? ORDER BY id DESC LIMIT 60`, [prueba, tel])).filas
      .map((x) => Object.assign(x, { cuando: localDe(new Date(x.creado), cfg.zona) }));
    const todas = (await platicas(bd, cfg, prueba, {})).platicas || [];
    const notas = (await sql(bd, 'SELECT privada, asistente FROM pacientes WHERE telefono = ? AND prueba = ?', [tel, prueba])).filas[0] || {};
    const nombre = (citas.find((x) => x.nombre) || recados.find((x) => x.nombre) || {}).nombre || '';
    return { ok: true, telefono: tel, nombre, ahora: localDe(new Date(), cfg.zona), citas, recados, platicas: todas.filter((x) => x.telefono === tel),
      privada: notas.privada || '', asistente: notas.asistente || '' };
  }
  // La lista: cada teléfono una vez, el contacto más reciente arriba.
  const m = {};
  const pon = (tel, nombre, cuando) => { tel = t10(tel); if (tel.length !== 10) return; const x = m[tel] || (m[tel] = { telefono: tel, nombre: '', ultimo: '' });
    if (nombre && !x.nombre) x.nombre = nombre; if (cuando > x.ultimo) x.ultimo = cuando; };
  for (const x of (await sql(bd, 'SELECT telefono, nombre, creado FROM citas WHERE prueba = ? ORDER BY id DESC LIMIT 2000', [prueba])).filas) pon(x.telefono, x.nombre, x.creado);
  for (const x of (await sql(bd, 'SELECT telefono, nombre, creado FROM recados WHERE prueba = ? ORDER BY id DESC LIMIT 2000', [prueba])).filas) pon(x.telefono, x.nombre, x.creado);
  const wa = (await sql(bd, "SELECT telefono, MAX(creado) AS creado FROM mensajes WHERE prueba = ? AND quien = 'paciente' GROUP BY telefono", [prueba]).catch(() => ({ filas: [] }))).filas;
  for (const x of wa) pon(x.telefono, '', x.creado);
  const lista = Object.values(m).filter((x) => prueba ? x.nombre : true)   // en la muestra, solo los de prueba con nombre (nunca chats privados)
    .sort((a, b) => (a.ultimo < b.ultimo ? 1 : -1)).slice(0, 500)
    .map((x) => ({ telefono: x.telefono, nombre: x.nombre, ultimo: x.ultimo ? localDe(new Date(x.ultimo), cfg.zona) : '' }));
  return { ok: true, pacientes: lista };
}

// Pausa vigente (lo vencido se ve como activo).
async function pausaDe(bd, cfg) {
  const f = (await sql(bd, "SELECT valor FROM config WHERE clave = 'pausa'")).filas[0];
  const R = require('./recepcion.js'), p = {};
  let v = {}; try { v = JSON.parse((f || {}).valor || '{}'); } catch (e) {}
  for (const c of ['llamadas', 'whatsapp']) p[c] = R.enPausa(v, c, cfg.zona) ? v[c] : '';
  return p;
}
// Ella misma: agregar una cita, apartar un rato (comida, cirugía) o cambiar una cita de hora.
// Todo queda en su agenda (su asistente ya no ofrece esa hora) y en su Google Calendar.
async function agenda(bd, cfg, prueba, d) {
  const R = require('./recepcion.js');
  const dia = String(d.dia || ''), hora = String(d.hora || ''), ahora = localDe(new Date(), cfg.zona);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !/^\d{2}:\d{2}$/.test(hora)) return { ok: false, texto: 'Elige el día y la hora' };
  const inicio = dia + 'T' + hora;
  if (inicio < ahora.slice(0, 16)) return { ok: false, texto: 'Esa hora ya pasó' };
  const choca = async (ini, fin, sinId) => (await sql(bd, `SELECT nombre, tipo FROM citas WHERE estado IN ${R.ESTADOS_OCUPAN} AND prueba = ? AND inicio < ? AND fin > ? AND id <> ? LIMIT 1`,
    [prueba, fin, ini, sinId || 0])).filas[0];
  const avisoDe = (nombre, tel, ini, texto) => tel ? { telefono: tel, texto: `Hola${nombre ? ' ' + nombre.split(' ')[0] : ''}, ${texto} ${R._piezas.enPalabras(ini)}. ¡Le esperamos!` } : null;
  if (d.accion === 'mover_cita') {
    const c = (await sql(bd, `SELECT id, inicio, fin, nombre, motivo, telefono, notas, gcal, estado, tipo FROM citas WHERE id = ? AND prueba = ? AND estado IN ${R.ESTADOS_OCUPAN}`, [Number(d.id) || 0, prueba])).filas[0];
    if (!c) return { ok: false, texto: 'Esa cita ya no está activa' };
    const fin = R._piezas.sumarMin(inicio, (new Date(c.fin + ':00Z') - new Date(c.inicio + ':00Z')) / 60000);
    const x = await choca(inicio, fin, c.id);
    if (x) return { ok: false, texto: x.tipo === 'bloqueo' ? 'A esa hora tienes un rato apartado' : `A esa hora ya tienes a ${x.nombre}` };
    await sql(bd, "UPDATE citas SET inicio = ?, fin = ?, cambiado = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?", [inicio, fin, c.id]);
    await R.alCalendario(bd, cfg, Object.assign(c, { inicio, fin }), 'mover', prueba);
    return { ok: true, texto: 'Cita cambiada', avisar: c.tipo === 'bloqueo' ? null : avisoDe(c.nombre, t10(c.telefono), inicio, 'le escribimos del consultorio: su cita quedó para el') };
  }
  if (d.accion === 'apartar_rato') {
    const hasta = String(d.hasta || '');
    if (!/^\d{2}:\d{2}$/.test(hasta) || hasta <= hora) return { ok: false, texto: 'La hora de fin va después de la de inicio' };
    const fin = dia + 'T' + hasta, nombre = String(d.motivo || '').trim().slice(0, 60) || 'Rato apartado';
    const r = await sql(bd, `INSERT INTO citas (inicio, fin, tipo, nombre, telefono, whatsapp, motivo, notas, conversacion, prueba, estado) VALUES (?, ?, 'bloqueo', ?, '', 0, '', '', 'panel', ?, 'confirmada') RETURNING id`,
      [inicio, fin, nombre, prueba]);
    const id = r.filas[0].id;
    await R.alCalendario(bd, cfg, { id, inicio, fin, nombre, motivo: '', bloqueo: true, desdePanel: true }, 'confirmada', prueba);
    const x = await choca(inicio, fin, id);
    return { ok: true, texto: 'Rato apartado: tu asistente ya no lo ofrece', aviso: x && x.tipo !== 'bloqueo' ? `Ojo: a esa hora ya tenías a ${x.nombre}. Revísalo en Tu semana.` : '' };
  }
  // agregar_cita
  const nombre = String(d.nombre || '').trim().slice(0, 80), tel = t10(d.telefono), tipo = d.tipo === 'primera_vez' ? 'primera_vez' : 'seguimiento';
  if (!nombre) return { ok: false, texto: 'Escribe el nombre' };
  if (d.telefono && tel.length !== 10) return { ok: false, texto: 'El teléfono va a 10 dígitos' };
  const fin = R._piezas.sumarMin(inicio, (cfg.duracion || {})[tipo] || 60);
  const x = await choca(inicio, fin, 0);
  if (x) return { ok: false, texto: x.tipo === 'bloqueo' ? 'A esa hora tienes un rato apartado' : `A esa hora ya tienes a ${x.nombre}` };
  const motivo = String(d.motivo || '').trim().slice(0, 200);
  const r = await sql(bd, `INSERT INTO citas (inicio, fin, tipo, nombre, telefono, whatsapp, motivo, notas, conversacion, prueba, estado) VALUES (?, ?, ?, ?, ?, 1, ?, '', 'panel', ?, 'confirmada') RETURNING id`,
    [inicio, fin, tipo, nombre, tel, motivo, prueba]);
  const id = r.filas[0].id;
  if (/^\d{1,9}$/.test(String(d.recado_id || ''))) await sql(bd, "UPDATE recados SET estado = 'atendido' WHERE id = ? AND prueba = ?", [Number(d.recado_id), prueba]);
  await R.alCalendario(bd, cfg, { id, inicio, fin, nombre, motivo, telefono: tel, desdePanel: true }, 'confirmada', prueba);
  return { ok: true, texto: 'Cita agregada', avisar: avisoDe(nombre, tel, inicio, 'le escribimos del consultorio para confirmarle su cita el') };
}

const ACCIONES = {
  confirmar: ["UPDATE citas SET estado = 'confirmada', cambiado = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ? AND prueba = ? AND estado = 'por_confirmar'", 'Cita confirmada'],
  no_puedo: ["UPDATE citas SET estado = 'no_puede', cambiado = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ? AND prueba = ? AND estado = 'por_confirmar'", 'Horario liberado'],
  cancelar: ["UPDATE citas SET estado = 'cancelada', cambiado = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ? AND prueba = ? AND estado IN ('por_confirmar','confirmada')", 'Cita cancelada'],
  quitar_rato: ["UPDATE citas SET estado = 'cancelada', cambiado = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ? AND prueba = ? AND tipo = 'bloqueo' AND estado = 'confirmada'", 'Rato liberado'],
  recado_listo: ["UPDATE recados SET estado = 'atendido' WHERE id = ? AND prueba = ? AND estado = 'nuevo'", 'Recado atendido'],
};

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  require('./_google-cal.js').usar(req);
  const d = req.method === 'POST' ? Object.assign({}, req.query || {}, await leer(req)) : (req.query || {});
  // De regreso de Google no viene ?c=: la página dejó anotado de qué negocio es el panel (galleta moon_panel_entrando).
  if (!d.c && d.credential) d.c = (String(req.headers.cookie || '').match(/(?:^|;\s*)moon_panel_entrando=([a-z0-9-]{2,40})/) || [])[1] || '';
  const cliente = String(d.c || '');
  const bd = base(cliente);
  const muestra = String(d.muestra || '') === '1';
  if (!bd) { res.status(404).json({ ok: false }); return; }
  // Regreso de Google ("Entrar con Google"): Google manda su credencial aquí; si su correo está en la lista, se queda adentro.
  if (req.method === 'POST' && d.credential) {
    const galletas = String(req.headers.cookie || '');
    const csrf = (galletas.match(/(?:^|;\s*)g_csrf_token=([^;]+)/) || [])[1];
    let destino = `/panel/${cliente}`;
    try {
      if (!csrf || csrf !== d.g_csrf_token) throw new Error('csrf');
      const correo = await tokenDeGoogle(d.credential);
      if (!(await correosDelPanel(bd)).includes(correo)) destino += '?sin_acceso=' + encodeURIComponent(correo);
      else res.setHeader('Set-Cookie', `${nombreGalleta(cliente)}=${crearSesion(cliente, correo)}; Path=/; Max-Age=${DIAS_SESION * 86400}; HttpOnly; Secure; SameSite=Lax`);
    } catch (e) { console.error('[panel] entrar', cliente, e.message); destino += '?no_entro=1'; }
    res.statusCode = 303; res.setHeader('Location', destino); res.end(); return;
  }
  if (d.accion === 'salir') {
    res.setHeader('Set-Cookie', `${nombreGalleta(cliente)}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
    res.status(200).json({ ok: true }); return;
  }
  const sesion = muestra ? null : await sesionValida(req, bd, cliente).catch(() => null);
  if (!muestra && !sesion) { res.status(200).json({ ok: false, entrar: true, google: process.env.GOOGLE_PANEL_ID || '' }); return; }
  const prueba = muestra ? 1 : 0;
  try {
    const cfg = JSON.parse((await sql(bd, "SELECT valor FROM config WHERE clave = 'negocio'")).filas[0].valor);
    if (req.method === 'POST' && d.accion === 'correccion') {
      // "Esto no estuvo bien": lo que ella dice que debió hacer su asistente, con la plática completa, para MOON.
      const texto = String(d.texto || '').trim().slice(0, 1500), mensaje = String(d.mensaje || '').slice(0, 800);
      if (texto.length < 3) { res.status(200).json({ ok: false, texto: 'Escribe qué debió hacer tu asistente' }); return; }
      await sql(bd, `CREATE TABLE IF NOT EXISTS correcciones (id INTEGER PRIMARY KEY AUTOINCREMENT, canal TEXT, ref TEXT, mensaje TEXT, texto TEXT,
        quien TEXT, estado TEXT DEFAULT 'recibido', respuesta TEXT, prueba INTEGER DEFAULT 0, creado TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')))`);
      await sql(bd, 'INSERT INTO correcciones (canal, ref, mensaje, texto, quien, prueba) VALUES (?, ?, ?, ?, ?, ?)',
        [d.canal === 'llamada' ? 'llamada' : 'whatsapp', String(d.ref || '').slice(0, 120), mensaje, texto, sesion ? sesion.e : 'muestra', prueba]);
      res.status(200).json({ ok: true, texto: 'Recibido. Te avisamos aquí cuando quede corregido.' });
      return;
    }
    if (req.method === 'POST' && d.accion === 'notas') {
      // Notas de un paciente: "solo para ti" (nadie más la lee) y "para tu asistente" (la toma en cuenta al atenderlo).
      const tel = t10(d.tel);
      if (tel.length !== 10) { res.status(200).json({ ok: false, texto: 'Falta el teléfono' }); return; }
      await sql(bd, TABLA_PACIENTES);
      await sql(bd, `INSERT INTO pacientes (telefono, prueba, privada, asistente, cambiado) VALUES (?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%SZ','now'))
        ON CONFLICT (telefono, prueba) DO UPDATE SET privada = excluded.privada, asistente = excluded.asistente, cambiado = excluded.cambiado`,
        [tel, prueba, String(d.privada || '').trim().slice(0, 1500), String(d.asistente || '').trim().slice(0, 500)]);
      res.status(200).json({ ok: true, texto: 'Notas guardadas' });
      return;
    }
    if (req.method === 'POST' && d.accion === 'no_vino') {
      // Solo citas que ya pasaron; su calendario se queda como estaba (la cita sí estuvo apartada).
      if (!/^\d{1,9}$/.test(String(d.id || ''))) { res.status(400).json({ ok: false }); return; }
      const r = await sql(bd, "UPDATE citas SET estado = 'no_vino', cambiado = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ? AND prueba = ? AND estado IN ('por_confirmar','confirmada') AND inicio <= ?",
        [Number(d.id), prueba, localDe(new Date(), cfg.zona)]);
      res.status(200).json({ ok: !!r.cambios, texto: r.cambios ? 'Anotado: no vino' : 'Esa cita todavía no pasa' });
      return;
    }
    if (req.method === 'POST' && (d.accion === 'pausar' || d.accion === 'reanudar')) {
      // Pausa de su asistente: llamadas (pasan directo a su celular), WhatsApp (contesta ella) o las dos.
      if (muestra) { res.status(200).json({ ok: false, texto: 'En la muestra no se pausa a la asistente real' }); return; }
      const actual = await pausaDe(bd, cfg);
      const canales = d.que === 'llamadas' ? ['llamadas'] : d.que === 'whatsapp' ? ['whatsapp'] : ['llamadas', 'whatsapp'];
      let hasta = '';
      if (d.accion === 'pausar') {
        const ahora = localDe(new Date(), cfg.zona);
        hasta = d.por === '1h' ? require('./recepcion.js')._piezas.sumarMin(ahora, 60) : d.por === 'manana' ? sumarDias(ahora.slice(0, 10), 1) + 'T07:00' : 'siempre';
      }
      for (const c of canales) actual[c] = hasta;
      await sql(bd, "INSERT INTO config (clave, valor) VALUES ('pausa', ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor", [JSON.stringify(actual)]);
      res.status(200).json({ ok: true, texto: d.accion === 'pausar' ? 'Tu asistente está en pausa' : 'Tu asistente ya atiende de nuevo', pausa: actual });
      return;
    }
    if (req.method === 'POST' && (d.accion === 'agregar_cita' || d.accion === 'apartar_rato' || d.accion === 'mover_cita')) {
      res.status(200).json(await agenda(bd, cfg, prueba, d));
      return;
    }
    if (d.vista === 'enchufe' && sesion && sesion.e === 'moondigitalia@gmail.com') {
      // Solo la cuenta de MOON: la dirección que se le da a Dualhook al conectar el WhatsApp de este cliente.
      const t = require('./whatsapp-recepcion.js')._piezas.token(cliente);
      res.status(200).json({ ok: true, url: `https://moondigitalia.com/api/whatsapp-recepcion?c=${cliente}&k=${t}`, token: t });
      return;
    }
    if (d.vista === 'pacientes' || d.vista === 'paciente') {
      res.status(200).json(await pacientes(bd, cfg, prueba, d));
      return;
    }
    if (d.vista === 'platicas' || d.vista === 'platica' || d.vista === 'llamada') {
      res.status(200).json(await platicas(bd, cfg, prueba, d));
      return;
    }
    if (req.method === 'POST' && (d.accion === 'cierre_agregar' || d.accion === 'cierre_quitar')) {
      // Días cerrados (vacaciones, puentes): los cambia ella; su asistente deja de ofrecer esos días al momento.
      if (muestra) { res.status(200).json({ ok: false, texto: 'En la muestra no se guardan cambios' }); return; }
      const hoy = hoyLocal(cfg.zona);
      const cierres = (cfg.cierres || []).filter((x) => x[1] >= hoy);
      let aviso = '';
      if (d.accion === 'cierre_agregar') {
        const de = String(d.desde || ''), a2 = String(d.hasta || d.desde || '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(de) || !/^\d{4}-\d{2}-\d{2}$/.test(a2) || a2 < de || a2 < hoy || (new Date(a2) - new Date(de)) > 120 * 864e5) {
          res.status(200).json({ ok: false, texto: 'Revisa las fechas' }); return;
        }
        cierres.push([de, a2]);
        const n = (await sql(bd, "SELECT COUNT(*) AS n FROM citas WHERE prueba = 0 AND estado IN ('por_confirmar','confirmada') AND substr(inicio, 1, 10) BETWEEN ? AND ?", [de, a2])).filas[0].n;
        if (n) aviso = n === 1 ? 'Ojo: ya tienes 1 cita esos días. Revísala en Tu semana.' : `Ojo: ya tienes ${n} citas esos días. Revísalas en Tu semana.`;
      } else {
        const i = Number(d.indice);
        if (!(i >= 0 && i < cierres.length)) { res.status(200).json({ ok: false, texto: 'Ya no estaba' }); return; }
        cierres.splice(i, 1);
      }
      cierres.sort((x, y) => (x[0] < y[0] ? -1 : 1));
      await sql(bd, "UPDATE config SET valor = json_set(valor, '$.cierres', json(?)) WHERE clave = 'negocio'", [JSON.stringify(cierres)]);
      res.status(200).json({ ok: true, texto: d.accion === 'cierre_agregar' ? 'Días cerrados guardados' : 'Días cerrados quitados', aviso });
      return;
    }
    if (req.method === 'POST') {
      const a = ACCIONES[d.accion];
      if (!a || !/^\d{1,9}$/.test(String(d.id || ''))) { res.status(400).json({ ok: false }); return; }
      const r = await sql(bd, a[0], [Number(d.id), prueba]);
      if (r.cambios && d.accion !== 'recado_listo') {   // su Google Calendar queda igual que su panel
        const c = (await sql(bd, 'SELECT id, estado, gcal, nombre, motivo, inicio, fin, telefono, notas FROM citas WHERE id = ?', [Number(d.id)])).filas[0];
        if (c) await require('./recepcion.js').alCalendario(bd, cfg, c, c.estado, prueba);
      }
      // El aviso al paciente (confirmación, cancelación u "otro horario") sale cuando su canal esté conectado; queda anotado.
      res.status(200).json({ ok: !!r.cambios, texto: r.cambios ? a[1] : 'Ya estaba hecho' });
      return;
    }
    const hoy = hoyLocal(cfg.zona);
    const lunes = lunesDe(hoy);
    const citas = (await sql(bd, `SELECT id, inicio, fin, tipo, nombre, telefono, whatsapp, motivo, notas, estado FROM citas
      WHERE prueba = ? AND estado IN ('por_confirmar','confirmada') AND inicio >= ? ORDER BY inicio LIMIT 200`, [prueba, sumarDias(lunes, -7)])).filas;
    const semana = await resumenSemana(bd, cfg, prueba, lunes).catch((e) => { console.error('[panel] resumen', e.message); return null; });
    const recados = (await sql(bd, `SELECT id, nombre, telefono, recado, urgente, creado FROM recados WHERE prueba = ? AND estado = 'nuevo' ORDER BY urgente DESC, id DESC LIMIT 40`, [prueba])).filas;
    res.status(200).json({ ok: true, negocio: cfg.nombre, muestra, correo: sesion ? sesion.e : '', hoy, lunes, horario: cfg.horario || {}, cierres: (cfg.cierres || []).filter((x) => x[1] >= hoy), ayuda: process.env.MOON_AYUDA_WHATSAPP || '', semana, citas, recados, pausa: muestra ? { llamadas: '', whatsapp: '' } : await pausaDe(bd, cfg) });
  } catch (e) {
    console.error('[panel]', cliente, e.message);
    res.status(200).json({ ok: false, error: 'No pudimos cargar tu panel. Intenta de nuevo en un momento.' });
  }
};
module.exports.link = link;
