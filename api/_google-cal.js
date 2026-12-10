// GOOGLE CALENDAR DE CADA NEGOCIO (Recepciones a Volumen, 10-dic-2026).
// Dos formas de conectarlo; lo de cada negocio vive en SU base (config 'calendario'), nunca aquí (repositorio público):
//   compartido → el negocio comparte su calendario con la dirección de MOON (agenda@…, sin llaves: Vercel OIDC → Google)
//                {"modo":"compartido","id":"<correo o id del calendario>"}
//   permitir   → respaldo: el negocio tocó "Permitir" (GOOGLE_OAUTH_ID / GOOGLE_OAUTH_SECRETO en Vercel)
//                {"modo":"permitir","id":"primary","renovar":"<token de renovación>"}
// Lo que hace: ver libre/ocupado (nunca lee nombres de sus eventos), anotar la cita, cambiarle el título y quitarla.
const crypto = require('crypto');

const fichas = {}; // fichas de acceso guardadas mientras viva la función (duran 1 hora)
const ctx = { oidc: '' }; // la credencial de Vercel de la petición en curso (cada entrada la pone con usar(req))
const PROYECTO = '574716606708'; // proyecto "MOON Recepciones" en Google Cloud (moondigitalia@gmail.com)
const DIRECCION = 'agenda@moon-recepciones.iam.gserviceaccount.com'; // la dirección con la que comparten su calendario
function usar(req) { const t = req && req.headers && req.headers['x-vercel-oidc-token']; if (t) ctx.oidc = String(t); }

async function ficha(cal) {
  const clave = cal.modo === 'permitir' ? 'p:' + crypto.createHash('sha256').update(String(cal.renovar)).digest('hex') : 'c';
  const f = fichas[clave];
  if (f && f.vence > Date.now() + 60000) return f.token;
  let cuerpo;
  if (cal.modo === 'permitir') {
    cuerpo = new URLSearchParams({ client_id: process.env.GOOGLE_OAUTH_ID || '', client_secret: process.env.GOOGLE_OAUTH_SECRETO || '', refresh_token: cal.renovar || '', grant_type: 'refresh_token' });
  } else {
    // Sin llaves guardadas: el servidor de MOON en Vercel se identifica con su credencial del momento (OIDC) y Google
    // le presta la dirección agenda@ por una hora. Solo producción de moon-digital-web puede hacerlo (lo cuida Google).
    if (!ctx.oidc) throw new Error('calendario sin credencial de Vercel');
    const sts = await fetch('https://sts.googleapis.com/v1/token', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ grantType: 'urn:ietf:params:oauth:grant-type:token-exchange', audience: '//iam.googleapis.com/projects/' + PROYECTO + '/locations/global/workloadIdentityPools/vercel/providers/vercel',
        scope: 'https://www.googleapis.com/auth/cloud-platform', requestedTokenType: 'urn:ietf:params:oauth:token-type:access_token', subjectTokenType: 'urn:ietf:params:oauth:token-type:jwt', subjectToken: ctx.oidc }),
    });
    const a = await sts.json().catch(() => ({}));
    if (!a.access_token) throw new Error('calendario sts ' + sts.status + ' ' + (a.error_description || a.error || ''));
    const r2 = await fetch(`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${DIRECCION}:generateAccessToken`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + a.access_token, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ scope: ['https://www.googleapis.com/auth/calendar'], lifetime: '3600s' }),
    });
    const b = await r2.json().catch(() => ({}));
    if (!b.accessToken) throw new Error('calendario prestamo ' + r2.status + ' ' + ((b.error && b.error.message) || '').slice(0, 120));
    fichas[clave] = { token: b.accessToken, vence: Date.parse(b.expireTime) || Date.now() + 3500000 };
    return b.accessToken;
  }
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: cuerpo, signal: AbortSignal.timeout(8000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('calendario sin permiso ' + r.status + ' ' + (j.error || ''));
  fichas[clave] = { token: j.access_token, vence: Date.now() + (j.expires_in || 3600) * 1000 };
  return j.access_token;
}

async function google(cal, metodo, ruta, cuerpo) {
  const r = await fetch('https://www.googleapis.com/calendar/v3' + ruta, {
    method: metodo,
    headers: { Authorization: 'Bearer ' + (await ficha(cal)), 'Content-Type': 'application/json' },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    signal: AbortSignal.timeout(9000),
  });
  if (metodo === 'DELETE' && (r.status === 204 || r.status === 404 || r.status === 410)) return {};
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('calendario ' + r.status + ' ' + ((j.error && j.error.message) || '').slice(0, 120));
  return j;
}

// ---------- horas: el negocio piensa en "AAAA-MM-DDTHH:MM" de su zona; Google, en UTC ----------
function desfase(zona, fecha) { // minutos que la zona va adelante de UTC en ese momento
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(fecha).map((x) => [x.type, x.value]));
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(fecha.getTime() / 60000) * 60000) / 60000;
}
function aUTC(local, zona) {
  const [f, h] = local.split('T');
  const supuesto = new Date(`${f}T${h}:00Z`);
  return new Date(supuesto.getTime() - desfase(zona, supuesto) * 60000).toISOString();
}
function aLocal(iso, zona) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

// ---------- lo que usa la recepcionista ----------
// Libre/ocupado entre dos horas locales. Si falla, avisa con error: la recepcionista no ofrece horarios y toma el recado.
async function ocupado(cal, zona, desde, hasta) {
  const j = await google(cal, 'POST', '/freeBusy', { timeMin: aUTC(desde, zona), timeMax: aUTC(hasta, zona), timeZone: zona, items: [{ id: cal.id }] });
  const c = (j.calendars || {})[cal.id] || {};
  if (c.errors && c.errors.length) throw new Error('calendario ' + c.errors[0].reason);
  return (c.busy || []).map((b) => [aLocal(b.start, zona), aLocal(b.end, zona)]);
}
const titulo = (estado, cita) => `${estado === 'confirmada' ? '' : 'Por confirmar · '}${cita.nombre}${cita.motivo ? ' (' + cita.motivo + ')' : ''}`;
async function anotar(cal, zona, cita, estado) {
  const j = await google(cal, 'POST', `/calendars/${encodeURIComponent(cal.id)}/events`, {
    summary: titulo(estado || 'por_confirmar', cita),
    description: [cita.bloqueo ? '' : `Teléfono: ${cita.telefono || 'no lo dio'}`, cita.notas ? `Notas: ${cita.notas}` : '', cita.desdePanel ? 'La anotaste desde tu panel.' : 'La apartó su asistente. Confírmela o cámbiela desde su panel.'].filter(Boolean).join('\n'),
    start: { dateTime: cita.inicio + ':00', timeZone: zona },
    end: { dateTime: cita.fin + ':00', timeZone: zona },
    reminders: { useDefault: true },
  });
  return j.id;
}
async function mover(cal, zona, id, cita) {   // la misma cita, a otra hora
  if (!id) return;
  await google(cal, 'PATCH', `/calendars/${encodeURIComponent(cal.id)}/events/${encodeURIComponent(id)}`,
    { start: { dateTime: cita.inicio + ':00', timeZone: zona }, end: { dateTime: cita.fin + ':00', timeZone: zona } });
}
async function cambiar(cal, id, estado, cita) {
  if (!id) return;
  if (estado === 'confirmada') await google(cal, 'PATCH', `/calendars/${encodeURIComponent(cal.id)}/events/${encodeURIComponent(id)}`, { summary: titulo(estado, cita) });
  else await google(cal, 'DELETE', `/calendars/${encodeURIComponent(cal.id)}/events/${encodeURIComponent(id)}`);
}

// La configuración del calendario de un negocio (o null si no tiene). sql = la función de su base.
async function delNegocio(sql, bd) {
  const { filas } = await sql(bd, "SELECT valor FROM config WHERE clave = 'calendario'");
  if (!filas[0]) return null;
  const cal = JSON.parse(filas[0].valor);
  return cal && cal.id && (cal.modo === 'compartido' || (cal.modo === 'permitir' && cal.renovar)) ? cal : null;
}

module.exports = { ocupado, anotar, cambiar, mover, delNegocio, ficha, usar, DIRECCION, _horas: { aUTC, aLocal } };
