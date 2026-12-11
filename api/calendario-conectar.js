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
const pagina = (cuerpo, titulo, sub) => require('./_pagina-moon.js')(titulo || 'Su Google Calendar', sub || '', cuerpo);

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
    if (!bd || !valida(cliente, k)) { res.status(401).send(pagina('<p>Pídanos un link nuevo.</p>', 'Este link ya no sirve')); return; }
    const volver = `<p><a class="boton" href="${VUELTA}?c=${cliente}&k=${firma(cliente)}">Volver</a></p>`;
    if (q.error) { res.status(200).send(pagina(`<p class="mal">No se dio el permiso.</p><p>Puede intentarlo de nuevo cuando quiera.</p>${volver}`)); return; }
    try {
      const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ code: String(q.code), client_id: process.env.GOOGLE_OAUTH_ID || '', client_secret: process.env.GOOGLE_OAUTH_SECRETO || '', redirect_uri: VUELTA, grant_type: 'authorization_code' }), signal: AbortSignal.timeout(9000) });
      const j = await r.json().catch(() => ({}));
      if (!j.refresh_token) throw new Error('sin permiso ' + (j.error || r.status));
      const cal = { modo: 'permitir', id: 'primary', renovar: j.refresh_token };
      await probar(bd, cal);
      await guardar(bd, cal);
      res.status(200).send(pagina('<p class="bien">Listo, quedó conectado.</p><p>Desde ahora su asistente no ofrece las horas en las que usted ya tiene algo, y cada cita que aparte aparece en su calendario marcada "Por confirmar".</p><p>Ya puede cerrar esta página.</p>'));
    } catch (e) {
      console.error('[calendario-conectar] permitir', cliente, e.message);
      res.status(200).send(pagina(`<p class="mal">No se pudo conectar.</p><p>Inténtelo de nuevo.</p>${volver}`));
    }
    return;
  }

  const cliente = String(q.c || '');
  const bd = base(cliente);
  if (!bd || !valida(cliente, q.k)) { res.status(401).send(pagina('<p>Pídanos un link nuevo.</p>', 'Este link ya no sirve')); return; }
  const k = firma(cliente);

  if (q.permitir === '1') {
    if (!process.env.GOOGLE_OAUTH_ID) { res.status(200).send(pagina('<p>Avísenos y lo conectamos juntos.</p>', 'Esta opción no está lista')); return; }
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
        // El mismo correo de su calendario es con el que entra a su panel ("Entrar con Google").
        await sql(bd, `INSERT INTO config (clave, valor) VALUES ('panel', json_object('correos', json_array(?)))
          ON CONFLICT(clave) DO UPDATE SET valor = CASE WHEN EXISTS (SELECT 1 FROM json_each(json_extract(config.valor, '$.correos')) WHERE value = ?)
            THEN config.valor ELSE json_set(config.valor, '$.correos[#]', ?) END`, [correo, correo, correo]).catch((e) => console.error('[calendario-conectar] panel', e.message));
        res.status(200).send(pagina('<p class="bien">Listo, quedó conectado.</p><p>Desde ahora su asistente no ofrece las horas en las que usted ya tiene algo, y cada cita que aparte aparece en su calendario marcada "Por confirmar".</p><p>Ya puede cerrar esta página.</p>'));
        return;
      } catch (e) {
        console.error('[calendario-conectar] compartido', cliente, e.message);
        aviso = `<p class="mal">Todavía no vemos su calendario.</p><p class="nota">Revise que lo haya compartido con la dirección de arriba y que en permisos diga "Realizar cambios". ${process.env.GOOGLE_OAUTH_ID ? 'Si su correo es de empresa y no lo deja compartir, use el otro camino de abajo.' : 'Si sigue sin quedar, avísenos y lo vemos en ese momento.'}</p>`;
      }
    }
  }
  const cuenta = G.DIRECCION;
  const ya = await sql(bd, "SELECT valor FROM config WHERE clave = 'calendario'").then((r) => r.filas[0]).catch(() => null);
  res.status(200).send(pagina(`${ya ? '<p class="bien">Ya hay un calendario conectado. Si lo hace otra vez, se cambia por el nuevo.</p>' : ''}
<p>Es como darle a una secretaria permiso de ver y anotar en su agenda. Se hace una sola vez, en una computadora donde ya tenga abierto su correo de Google.</p>
<h2><span class="n">1</span>Abra su calendario</h2>
<ol>
<li>En otra pestaña, escriba <b>calendar.google.com</b> y dele Enter. Se abre su calendario de Google.</li>
<li>A la izquierda hay una lista que dice <b>Mis calendarios</b>. Ponga el ratón encima de su nombre: aparecen <b>3 puntitos</b> a la derecha. Tóquelos.</li>
<li>Elija <b>Configuración y uso compartido</b>.</li>
</ol>
<h2><span class="n">2</span>Compártalo con su asistente</h2>
<ol>
<li>Baje hasta donde dice <b>Compartir con personas o grupos específicos</b> y toque <b>Agregar personas y grupos</b>.</li>
<li>Toque <b>Copiar</b> aquí abajo y pegue en el cuadro (clic derecho → <b>Pegar</b>). Es la dirección de su asistente:
<span class="dir">${esc(cuenta)}</span> <button type="button" onclick="navigator.clipboard.writeText(this.previousElementSibling.textContent);this.textContent='Copiado'">Copiar</button></li>
<li>Toque la dirección que aparece debajo del cuadro.</li>
<li>Donde dice <b>Permisos</b>, elija <b>Realizar cambios en eventos</b> (o "Realizar cambios") y toque <b>Enviar</b>.</li>
</ol>
<h2><span class="n">3</span>Revisemos que quedó</h2>
<p>Escriba aquí el correo de Google de su calendario y toque <b>Revisar</b>.</p>
<form method="post"><label for="correo">Su correo de Google</label><input id="correo" name="correo" type="email" autocomplete="email" required placeholder="nombre@gmail.com"><button>Revisar</button></form>
${aviso}
${process.env.GOOGLE_OAUTH_ID ? `<p class="nota">¿Su correo es de empresa y no le deja compartirlo? <a href="${VUELTA}?c=${cliente}&k=${k}&permitir=1">Conéctelo aquí</a>. Si Google muestra un aviso, toque <b>Avanzado</b> y luego <b>Ir a MOON</b>.</p>` : ''}`, 'Conecte su Google Calendar', 'Así cada cita que aparte su asistente aparece sola en su calendario.'));
};
module.exports.firma = firma;
