// GOOGLE CALENDAR DE CADA NEGOCIO (Recepciones a Volumen, 10-dic-2026).
// Dos formas de conectarlo; lo de cada negocio vive en SU base (config 'calendario'), nunca aquí (repositorio público):
//   compartido → el negocio comparte su calendario con la dirección de MOON (cuenta de servicio, GOOGLE_CAL_CUENTA en Vercel)
//                {"modo":"compartido","id":"<correo o id del calendario>"}
//   permitir   → respaldo: el negocio tocó "Permitir" (GOOGLE_OAUTH_ID / GOOGLE_OAUTH_SECRETO en Vercel)
//                {"modo":"permitir","id":"primary","renovar":"<token de renovación>"}
// Lo que hace: ver libre/ocupado (nunca lee nombres de sus eventos), anotar la cita, cambiarle el título y quitarla.
const crypto = require('crypto');

const fichas = {}; // fichas de acceso guardadas mientras viva la función (duran 1 hora)

const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');

async function ficha(cal) {
  const clave = cal.modo === 'permitir' ? 'p:' + crypto.createHash('sha256').update(String(cal.renovar)).digest('hex') : 'c';
  const f = fichas[clave];
  if (f && f.vence > Date.now() + 60000) return f.token;
  let cuerpo;
  if (cal.modo === 'permitir') {
    cuerpo = new URLSearchParams({ client_id: process.env.GOOGLE_OAUTH_ID || '', client_secret: process.env.GOOGLE_OAUTH_SECRETO || '', refresh_token: cal.renovar || '', grant_type: 'refresh_token' });
  } else {
    const cuenta = JSON.parse(process.env.GOOGLE_CAL_CUENTA || '{}');
    if (!cuenta.client_email || !cuenta.private_key) throw new Error('calendario sin cuenta de MOON');
    const ahora = Math.floor(Date.now() / 1000);
    const cabeza = b64({ alg: 'RS256', typ: 'JWT' });
    const datos = b64({ iss: cuenta.client_email, scope: 'https://www.googleapis.com/auth/calendar', aud: 'https://oauth2.googleapis.com/token', iat: ahora, exp: ahora + 3600 });
    const firma = crypto.createSign('RSA-SHA256').update(cabeza + '.' + datos).sign(cuenta.private_key).toString('base64url');
    cuerpo = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${cabeza}.${datos}.${firma}` });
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
async function anotar(cal, zona, cita) {
  const j = await google(cal, 'POST', `/calendars/${encodeURIComponent(cal.id)}/events`, {
    summary: titulo('por_confirmar', cita),
    description: [`Teléfono: ${cita.telefono || 'no lo dio'}`, cita.notas ? `Notas: ${cita.notas}` : '', 'La apartó su asistente. Confírmela o cámbiela desde su panel.'].filter(Boolean).join('\n'),
    start: { dateTime: cita.inicio + ':00', timeZone: zona },
    end: { dateTime: cita.fin + ':00', timeZone: zona },
    reminders: { useDefault: true },
  });
  return j.id;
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

module.exports = { ocupado, anotar, cambiar, delNegocio, ficha, _horas: { aUTC, aLocal } };
