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
  res.status(200).send(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Conexión de ${esc(neg.nombre || 'su asistente')} · MOON</title>
<style>body{font-family:system-ui,sans-serif;max-width:34rem;margin:0 auto;padding:1.25rem;font-size:17px;color:#111;background:#f6f3ee;line-height:1.45}
h1{font-size:1.45rem;margin:.2rem 0 .6rem}h2{font-size:1.15rem;margin:1.6rem 0 .4rem}ol{padding-left:1.2rem;margin:.3rem 0}li{margin:.45rem 0}
.cod{display:inline-block;padding:.35rem .8rem;border-radius:999px;background:#fff;border:1px solid #bbb;font-family:ui-monospace,monospace;font-size:17px;user-select:all;white-space:nowrap}
.ojo{background:#fff4d6;border-radius:1.2rem;padding:.8rem 1rem;margin:.6rem 0}.n{font-weight:800;color:#1d3fbf}
a.boton{display:inline-block;margin-top:.4rem;padding:.8rem 1.5rem;font-weight:700;border-radius:999px;background:#1d3fbf;color:#fff;text-decoration:none}</style></head><body>
<h1>Conexión de ${esc(neg.nombre || 'su asistente')}</h1>
<p>En este orden. Cada paso trae su prueba: si la prueba sale bien, se pasa al siguiente.</p>

<h2><span class="n">1.</span> Teléfono (2 minutos)</h2>
<p>Primero pregunta: ¿el número del consultorio es un <b>celular</b> o un <b>teléfono fijo</b>?</p>
${urgencias ? `<div class="ojo">Si el número del consultorio es el mismo celular de la doctora (<b>${urgencias}</b>), avísanos antes de desviar: ahí es a donde su asistente pasa las urgencias.</div>` : ''}
<p><b>Si es celular</b> (Telcel, AT&amp;T, Movistar): desde ese celular marca este código y oprime llamar. Todas las llamadas pasan a su asistente al instante.</p>
<p><span class="cod">**21*${esc(destino)}#</span></p>
<p><b>Si es fijo de Telmex</b>: descuelga, espera el tono y marca <span class="cod">*21*${esc(destino)}</span>. Si no lo acepta, avísanos y lo vemos en el momento.</p>
<p><b>Prueba:</b> desde tu celular llama al número del consultorio. Debe contestar su asistente.</p>
<p class="ojo">Para quitarlo cuando lo pidan: en celular <span class="cod">##21#</span>; en fijo <span class="cod">#21#</span>.</p>

<h2><span class="n">2.</span> WhatsApp Business</h2>
<ol>
<li>Todo se hace <b>desde el aparato donde ella ya tiene abierto su Facebook</b>. Nada de otras computadoras.</li>
<li>Abre ahí el link de conexión que te mandamos y sigue los pasos: elige su negocio y su número de WhatsApp Business.</li>
<li>Cuando su app de WhatsApp Business le pida confirmar, ella acepta.</li>
<li>Avísanos al terminar: nosotros dejamos su asistente enlazado de nuestro lado.</li>
</ol>
<p><b>Prueba:</b> desde tu celular personal escríbele "Hola, quiero una cita" al WhatsApp del consultorio. Debe contestar su asistente.</p>

<h2><span class="n">3.</span> Su Google Calendar (1 minuto, en computadora)</h2>
<p>${cfg.calendario ? '<b>Ya está conectado.</b> Si quiere cambiarlo, se vuelve a hacer con este botón.' : 'En una computadora donde ella tenga abierto su Google, abre este link y sigue los 3 pasos. Al final pon su correo y toca "Revisar que quedó".'}</p>
<p><a class="boton" href="${esc(calLink)}">Conectar su calendario</a></p>

<h2><span class="n">4.</span> El nombre de su asistente</h2>
<p>Pregúntale cómo quiere que se llame y mándanoslo. Lo cambiamos ahí mismo, en minutos.</p>

<h2><span class="n">5.</span> Prueba final</h2>
<ol><li>Llama al consultorio y pide una cita.</li><li>Escribe por WhatsApp y pide otra.</li><li>Avísanos: revisamos por dentro que las dos citas llegaron a su panel y a su calendario.</li></ol>
</body></html>`);
};
module.exports.firma = firma;
