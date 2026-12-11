// GUÍA DEL DÍA DE CONEXIÓN (Recepciones a Volumen, 10-dic-2026): lo que abre quien va con el cliente (Dan), en orden.
//   GET ?c=<cliente>&k=<firma>
// Los números del cliente viven en SU base (config 'conexion' y 'negocio'), nunca aquí: este repositorio es público.
const crypto = require('crypto');

function base(cliente) {
  let mapa = {};
  try { mapa = JSON.parse(process.env.RECEPCION_BASES || '{}'); } catch (e) { mapa = {}; }
  return /^[a-z0-9-]{2,40}$/.test(cliente || '') ? mapa[cliente] : null;
}
const firma = (cliente) => crypto.createHmac('sha256', String(process.env.CF_D1_TOKEN || '') + ':conexion-dia').update(cliente).digest('hex').slice(0, 32);
async function sql(bd, q, params) {
  const { CF_ACCOUNT_ID, CF_D1_TOKEN } = process.env;
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/d1/database/${bd}/query`, {
    method: 'POST', headers: { Authorization: `Bearer ${CF_D1_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sql: q, params: params || [] }), signal: AbortSignal.timeout(12000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.success) throw new Error('base ' + r.status);
  return ((j.result && j.result[0]) || {}).results || [];
}
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bonito = (t) => { const d = String(t || '').replace(/\D/g, '').slice(-10); return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : ''; };

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  const cliente = String(q.c || '');
  const bd = base(cliente);
  const a = Buffer.from(String(q.k || '')), b = Buffer.from(firma(cliente));
  if (!bd || a.length !== b.length || !crypto.timingSafeEqual(a, b)) { res.status(401).send('Este link no es válido'); return; }
  const filas = await sql(bd, "SELECT clave, valor FROM config WHERE clave IN ('negocio','conexion','calendario')");
  const cfg = Object.fromEntries(filas.map((f) => [f.clave, JSON.parse(f.valor)]));
  const neg = cfg.negocio || {}, con = cfg.conexion || {};
  const destino = String(con.desvio_a || '').replace(/\D/g, '').slice(-10);
  const urgencias = bonito(neg.avisar_a);
  const calLink = `https://moondigitalia.com/api/calendario-conectar?c=${cliente}&k=${require('./calendario-conectar.js').firma(cliente)}`;
  const nombre = esc(neg.nombre || 'su consultorio');
  res.status(200).send(require('./_pagina-moon.js')(`Conexión de ${nombre}`, (neg.asistente ? 'Cinco pasos' : 'Seis pasos') + ', en este orden. Al terminar cada uno se hace una prueba rápida antes de pasar al siguiente.' + (neg.asistente ? ' Su asistente se llama ' + esc(neg.asistente) + '.' : ''), `
<h2><span class="n">1</span>Que las llamadas lleguen a su asistente</h2>
<p>Pregúntale primero: ¿el número del consultorio es <b>celular</b> o <b>teléfono fijo</b>?</p>
${urgencias ? `<p class="nota">Si el número del consultorio es su mismo celular personal (<b>${urgencias}</b>), avísanos antes de seguir. A ese número su asistente le pasa las urgencias.</p>` : ''}
<p><b>Si es celular:</b> desde ese celular, marca esto como si fuera una llamada:</p>
<p><span class="cod">**21*${esc(destino)}#</span></p>
<p><b>Si es fijo:</b> descuelga, espera el tono y marca <span class="cod">*21*${esc(destino)}</span></p>
<p><b>Prueba:</b> llama desde tu celular al número del consultorio. Debe contestar su asistente.</p>
<p class="nota">Si algún día quiere que vuelvan a sonarle a ella: en celular marca <span class="cod">##21#</span> y en fijo <span class="cod">#21#</span>.</p>

<h2><span class="n">2</span>Que su WhatsApp lo conteste su asistente</h2>
<ol>
<li>Hazlo <b>en el aparato donde ella ya tiene abierto su Facebook</b>. Así no hace falta ninguna contraseña.</li>
<li>${con.whatsapp_link ? `Toca este botón en ese aparato y elige su negocio y su número de WhatsApp:</li></ol><p><a class="boton" href="${esc(con.whatsapp_link)}">Conectar su WhatsApp</a></p><ol start="3">` : 'Aquí aparecerá el botón para conectarlo. Si no lo ves, avísanos antes de empezar este paso.</li>'}
<li>Cuando su WhatsApp le pida confirmar, ella acepta.</li>
<li>Avísanos al terminar.</li>
</ol>
<p><b>Prueba:</b> escríbele "Hola, quiero una cita" desde tu celular. Debe contestar su asistente.</p>

<h2><span class="n">3</span>Que sus citas caigan en su Google Calendar</h2>
<p>${cfg.calendario ? '<b>Su calendario ya está conectado.</b> Si quiere usar otro, se hace otra vez con este botón.' : 'Hazlo en una computadora donde ella tenga abierto su correo de Google. El botón te lleva a 3 pasos cortos.'}</p>
<p><a class="boton" href="${esc(calLink)}">Conectar su calendario</a></p>

${neg.asistente ? '' : `<h2><span class="n">4</span>El nombre de su asistente</h2>
<p>Pregúntale cómo quiere que se llame y mándanoslo. Lo cambiamos en ese momento.</p>
`}
<h2><span class="n">${neg.asistente ? 4 : 5}</span>Su panel</h2>
<p>Aquí ella ve todo lo que hace su asistente: las citas por confirmar (las confirma o libera el horario con un toque), sus próximas citas y los recados, con las urgencias primero.</p>
<ol>
<li>Ábrelo en <b>su celular</b>. Toca <b>Acceder con Google</b> y elige el mismo correo de su calendario (el paso 3 ya le dio permiso a ese correo).</li>
<li>Guárdalo en su pantalla de inicio, como una app. Si al abrirlo desde ahí le pide entrar otra vez, es normal: solo esa vez.</li>
</ol>
<p class="nota">Si su calendario no se pudo conectar, mándanos su correo de Google y le damos permiso en ese momento.</p>
<p><a class="boton" href="${esc(require('./recepcion-panel.js').link(cliente))}">Abrir su panel</a></p>

<h2><span class="n">${neg.asistente ? 5 : 6}</span>Prueba final</h2>
<ol><li>Llama al consultorio y pide una cita.</li><li>Escribe por WhatsApp y pide otra.</li><li>Abre su panel: ahí deben aparecer las dos. Avísanos y revisamos que también estén en su calendario.</li></ol>`));
};
module.exports.firma = firma;
