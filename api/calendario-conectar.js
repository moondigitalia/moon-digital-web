// CONECTAR EL GOOGLE CALENDAR DE UN NEGOCIO (Recepciones a Volumen, 10-dic-2026). Lo abre quien conecta (Dan) con el link firmado.
//   GET  ?c=<cliente>&k=<firma>              → la página: dirección de MOON para compartir + su correo + "Revisar"
//   POST (formulario)                        → guarda su correo y prueba en ese momento que su asistente sí ve su calendario
//   GET  ?c&k&permitir=1                     → respaldo: lo manda a Google a tocar "Permitir"
//   GET  ?code&state                         → regreso de Google: guarda el permiso y lo prueba
// Lo de cada negocio (su correo, su permiso) vive en SU base, nunca aquí: este repositorio es público.
const crypto = require('crypto');
const G = require('./_google-cal.js');

const VUELTA = 'https://moondigitalia.com/api/calendario-conectar';
function base(cliente) {
  let mapa = {};
  try { mapa = JSON.parse(process.env.RECEPCION_BASES || '{}'); } catch (e) { mapa = {}; }
  return /^[a-z0-9-]{2,40}$/.test(cliente || '') ? mapa[cliente] : null;
}
const firma = (cliente) => crypto.createHmac('sha256', String(process.env.CF_D1_TOKEN || '') + ':calendario-conectar').update(cliente).digest('hex').slice(0, 32);
function valida(cliente, k) {
  const a = Buffer.from(String(k || '')), b = Buffer.from(firma(cliente));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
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
    req.on('data', (c) => { s += c; if (s.length > 5000) req.destroy(); });
    req.on('end', () => { try { ok(Object.fromEntries(new URLSearchParams(s))); } catch (e) { ok({}); } });
    req.on('error', () => ok({}));
  });
}
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pagina = (cuerpo) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Conectar calendario · MOON</title>
<style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:0 auto;padding:1.5rem;font-size:17px;color:#111;background:#f6f3ee;line-height:1.45}h1{font-size:1.4rem}ol{padding-left:1.2rem}li{margin:.5rem 0}
.dir{display:block;margin:.4rem 0;padding:.8rem 1rem;border-radius:1.2rem;background:#fff;border:1px solid #bbb;font-family:ui-monospace,monospace;font-size:15px;word-break:break-all;user-select:all}
label{display:block;margin:1rem 0 .3rem;font-weight:600}input{display:block;width:100%;box-sizing:border-box;padding:.8rem 1rem;font-size:16px;border:1px solid #bbb;border-radius:999px}
button,a.boton{display:inline-block;margin-top:.8rem;padding:.85rem 1.6rem;font-size:16px;font-weight:700;border:0;border-radius:999px;background:#1d3fbf;color:#fff;text-decoration:none}
.bien{color:#0a6b2d;font-weight:700}.mal{color:#a31515;font-weight:700}.nota{color:#333;font-size:16px}</style></head><body>${cuerpo}</body></html>`;

async function probar(bd, cal) {
  const cfg = JSON.parse((await sql(bd, "SELECT valor FROM config WHERE clave = 'negocio'")).filas[0].valor);
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: cfg.zona }).format(new Date());
  await G.ocupado(cal, cfg.zona, `${hoy}T00:00`, `${hoy}T23:59`);
  // Y que sí puede escribir: anota una cita de prueba de un minuto en la madrugada y la quita en el acto.
  const id = await G.anotar(cal, cfg.zona, { inicio: `${hoy}T03:00`, fin: `${hoy}T03:01`, nombre: 'Prueba de conexión de MOON (se borra sola)' });
  await G.cambiar(cal, id, 'quitar');
}
async function guardar(bd, cal) {
  await sql(bd, "INSERT INTO config (clave, valor) VALUES ('calendario', ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor", [JSON.stringify(cal)]);
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  G.usar(req);
  const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);

  // Regreso de Google después de "Permitir".
  if (q.code || q.error) {
    const [cliente, k] = String(q.state || '').split('.');
    const bd = base(cliente);
    if (!bd || !valida(cliente, k)) { res.status(401).send(pagina('<h1>Este link no es válido</h1>')); return; }
    const volver = `<p><a class="boton" href="${VUELTA}?c=${cliente}&k=${firma(cliente)}">Volver</a></p>`;
    if (q.error) { res.status(200).send(pagina(`<h1 class="mal">No se dio el permiso</h1><p>Puede intentarlo de nuevo cuando quiera.</p>${volver}`)); return; }
    try {
      const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ code: String(q.code), client_id: process.env.GOOGLE_OAUTH_ID || '', client_secret: process.env.GOOGLE_OAUTH_SECRETO || '', redirect_uri: VUELTA, grant_type: 'authorization_code' }), signal: AbortSignal.timeout(9000) });
      const j = await r.json().catch(() => ({}));
      if (!j.refresh_token) throw new Error('sin permiso ' + (j.error || r.status));
      const cal = { modo: 'permitir', id: 'primary', renovar: j.refresh_token };
      await probar(bd, cal);
      await guardar(bd, cal);
      res.status(200).send(pagina('<h1 class="bien">Calendario conectado</h1><p>Su asistente ya ve su calendario: no ofrece horas en las que usted tiene algo, y cada cita que aparte aparece ahí marcada "Por confirmar".</p><p>Ya puede cerrar esta página.</p>'));
    } catch (e) {
      console.error('[calendario-conectar] permitir', cliente, e.message);
      res.status(200).send(pagina(`<h1 class="mal">No se pudo conectar</h1><p>Inténtelo de nuevo.</p>${volver}`));
    }
    return;
  }

  const cliente = String(q.c || '');
  const bd = base(cliente);
  if (!bd || !valida(cliente, q.k)) { res.status(401).send(pagina('<h1>Este link no es válido</h1>')); return; }
  const k = firma(cliente);

  if (q.permitir === '1') {
    if (!process.env.GOOGLE_OAUTH_ID) { res.status(200).send(pagina('<h1>Esta opción todavía no está lista</h1>')); return; }
    const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
      client_id: process.env.GOOGLE_OAUTH_ID, redirect_uri: VUELTA, response_type: 'code', access_type: 'offline', prompt: 'consent',
      scope: 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy', state: `${cliente}.${k}`,
    });
    res.statusCode = 302; res.setHeader('Location', url); res.end(); return;
  }

  let aviso = '';
  if (req.method === 'POST') {
    const d = await leer(req);
    const correo = String(d.correo || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) aviso = '<p class="mal">Revise el correo: parece que le falta algo.</p>';
    else {
      try {
        const cal = { modo: 'compartido', id: correo };
        await probar(bd, cal);
        await guardar(bd, cal);
        res.status(200).send(pagina('<h1 class="bien">Calendario conectado</h1><p>Su asistente ya ve su calendario: no ofrece horas en las que usted tiene algo, y cada cita que aparte aparece ahí marcada "Por confirmar".</p><p>Ya puede cerrar esta página.</p>'));
        return;
      } catch (e) {
        console.error('[calendario-conectar] compartido', cliente, e.message);
        aviso = `<p class="mal">Todavía no vemos su calendario.</p><p class="nota">Revise que lo haya compartido con la dirección de arriba y que en permisos diga "Realizar cambios". ${process.env.GOOGLE_OAUTH_ID ? 'Si su correo es de empresa y no lo deja compartir, use el otro camino de abajo.' : 'Si sigue sin quedar, avísenos y lo vemos en ese momento.'}</p>`;
      }
    }
  }
  const cuenta = G.DIRECCION;
  const ya = await sql(bd, "SELECT valor FROM config WHERE clave = 'calendario'").then((r) => r.filas[0]).catch(() => null);
  res.status(200).send(pagina(`<h1>Conectar su Google Calendar</h1>
${ya ? '<p class="bien">Ya hay un calendario conectado. Si lo vuelve a hacer, se cambia por el nuevo.</p>' : ''}
<p>Así cada cita que aparte su asistente aparece sola en su calendario. Se hace una sola vez, desde una computadora donde ya tenga abierto su Google.</p>
<ol>
<li>Abra <b>calendar.google.com</b>. A la izquierda, en "Mis calendarios", pase el cursor sobre su calendario, toque los tres puntos y elija <b>Configuración y uso compartido</b>.</li>
<li>En <b>Compartir con personas o grupos específicos</b>, toque <b>Agregar personas y grupos</b> y pegue esta dirección:<span class="dir">${esc(cuenta || 'falta prepararla')}</span></li>
<li>Toque la sugerencia con esa dirección que aparece debajo. En permisos elija <b>Realizar cambios (ver eventos privados como disponible/ocupado)</b>. Toque <b>Enviar</b>.</li>
</ol>
<form method="post"><label for="correo">Su correo de Google</label><input id="correo" name="correo" type="email" autocomplete="email" required placeholder="nombre@gmail.com"><button>Revisar que quedó</button></form>
${aviso}
${process.env.GOOGLE_OAUTH_ID ? `<p class="nota" style="margin-top:2rem">¿Su correo es de empresa y no lo deja compartir? <a href="${VUELTA}?c=${cliente}&k=${k}&permitir=1">Conéctelo con el botón de Google</a>. Google puede mostrar un aviso de "app no verificada": toque <b>Avanzado</b> y luego <b>Ir a MOON</b>.</p>` : ''}`));
};
module.exports.firma = firma;
