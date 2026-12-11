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
  const tokenWa = require('./whatsapp-recepcion.js')._piezas.token(cliente);
  const enchufe = `https://moondigitalia.com/api/whatsapp-recepcion?c=${cliente}&k=${tokenWa}`;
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
<p>Se hace en <b>la computadora de ella</b>. Tú entras a nuestra cuenta un ratito, ella conecta su WhatsApp, y al final <b>sacas nuestra cuenta</b> para que no quede nada nuestro en su computadora.</p>
<p><b>Antes, pídele permiso.</b> Puedes decirle así:</p>
<p class="nota">"Doctora, para conectar su WhatsApp necesito abrir en su computadora una pestaña de incógnito de Google, de las que no guardan nada. No cierra ni toca sus otras pestañas ni sus cosas. Usted solo entra a su Facebook cuando le aparezca, y al terminar yo cierro todo. ¿Me da permiso de usarla un ratito?"</p>
<ul>
<li><b>Si dice que sí:</b> sigue con la parte A.</li>
<li><b>Si quiere revisar o cerrar algo antes:</b> dale su tiempo. Que ella misma cierre o guarde lo que quiera; tú no toques nada de lo suyo.</li>
<li><b>Si dice que no o que mejor otro día:</b> no insistas. Sáltate este paso, sigue con el paso 3 y avísanos. Lo hacemos cuando ella diga.</li>
</ul>
<p><b>A. Abre una pestaña de incógnito de Google.</b></p>
<ol>
<li>En Chrome toca los <b>3 puntitos</b> de arriba a la derecha → <b>Nueva ventana de incógnito</b>. Se ve oscura.</li>
<li>Ahí escribe <b>dualhook.com</b> y toca <b>Log in</b> → <b>Continue with Google</b>.</li>
<li>Correo: <b>moondigitalia@gmail.com</b>. La contraseña te la pasa Kid por mensaje. No la escribas en ningún otro lado.</li>
<li>Si Google pide verificar: toca <b>Probar otra forma</b> → <b>Código de respaldo</b> y escribe uno de estos (cada uno sirve una sola vez):${(con.codigos || []).map((c) => ` <span class="cod">${esc(c)}</span>`).join(' ')}</li>
</ol>
<p><b>B. Ella conecta su WhatsApp.</b></p>
<ol>
<li>Toca <b>Connect WhatsApp</b> y llena 3 cuadros. Para cada uno toca <b>Copiar</b> aquí y luego pégalo allá (clic derecho → Pegar):
<br>Connection name: <span class="cod">${nombre}</span> <button type="button" onclick="navigator.clipboard.writeText(this.previousElementSibling.textContent);this.textContent='Copiado'">Copiar</button>
<br>Webhook URL: <span class="cod" style="white-space:normal;word-break:break-all">${esc(enchufe)}</span> <button type="button" onclick="navigator.clipboard.writeText(this.previousElementSibling.textContent);this.textContent='Copiado'">Copiar</button>
<br>Verify token: <span class="cod" style="white-space:normal;word-break:break-all">${esc(tokenWa)}</span> <button type="button" onclick="navigator.clipboard.writeText(this.previousElementSibling.textContent);this.textContent='Copiado'">Copiar</button></li>
<li>Marca la cajita de abajo y toca <b>Test endpoint</b>: debe salir en verde. Luego <b>Continue</b> hasta <b>Connect</b>. Si el navegador dice que bloqueó una ventana, toca <b>Permitir</b>.</li>
<li>Se abre una ventana de Facebook: <b>ella</b> entra con <b>su</b> Facebook. Tú no tocas nada de ella.</li>
<li>Que elija <b>conectar su WhatsApp Business que ya usa</b> y escriba el número del consultorio.</li>
<li>Le llega un mensaje en su <b>WhatsApp Business</b>: que toque <b>Conectar</b>. Si le pregunta si comparte sus chats, <b>No compartir</b>.</li>
<li>Le sale un <b>código</b>: que lo escriba en la ventana de Facebook.</li>
<li><b>Avísanos.</b> Nosotros terminamos lo demás desde aquí. Espera nuestro "listo" antes de seguir.</li>
</ol>
<p><b>C. Saca nuestra cuenta. No te lo saltes.</b> Cerrar la pestaña <b>no basta</b>: la cuenta se queda abierta mientras haya una ventana de incógnito abierta.</p>
<ol>
<li>En Dualhook, toca nuestro nombre o foto arriba → <b>Log out</b>.</li>
<li>En esa misma ventana escribe <b>accounts.google.com/Logout</b> y dale Enter. Eso saca la cuenta de Google.</li>
<li>Cierra <b>todas</b> las ventanas oscuras de incógnito, una por una.</li>
<li>Abre una ventana oscura nueva y entra a <b>dualhook.com</b>: debe pedirte entrar. Si te pide entrar, ya no queda nada nuestro. Ciérrala.</li>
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
