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
<p><b>Qué vamos a hacer:</b> unir el WhatsApp Business de la doctora con su asistente. Eso se hace en una página que se llama <b>Dualhook</b>. En Dualhook nosotros, MOON Digital, ya tenemos una cuenta. Tú vas a entrar a <b>la cuenta de MOON Digital en Dualhook</b>, desde <b>la computadora de la doctora</b>. Ella solo pone su Facebook y su WhatsApp. Al final <b>sacas la cuenta de MOON Digital</b> de su computadora.</p>
<p><b>Antes, pídele permiso.</b> Puedes decirle así:</p>
<p class="nota">"Doctora, para conectar su WhatsApp necesito abrir en su computadora una pestaña de incógnito de Google, de las que no guardan nada. No cierra ni toca sus otras pestañas ni sus cosas. Usted solo entra a su Facebook cuando le aparezca, y al terminar yo cierro todo. ¿Me da permiso de usarla un ratito?"</p>
<ul>
<li><b>Si dice que sí:</b> sigue con la parte A.</li>
<li><b>Si quiere revisar o cerrar algo antes:</b> dale su tiempo. Que ella misma cierre o guarde lo que quiera; tú no toques nada de lo suyo.</li>
<li><b>Si dice que no o que mejor otro día:</b> no insistas. Sáltate este paso, sigue con el paso 3 y avísanos. Lo hacemos cuando ella diga.</li>
</ul>

<p><b>A. Abre una pestaña de incógnito de Google.</b></p>
<ol>
<li>Abre <b>Google Chrome</b> en su computadora (el círculo de colores rojo, amarillo y verde).</li>
<li>Arriba a la derecha toca los <b>3 puntitos</b> → <b>Nueva ventana de incógnito</b>. Se abre una ventana oscura con un dibujito de sombrero y lentes. Todo lo que sigue se hace <b>en esa ventana oscura</b>.</li>
</ol>

<p><b>B. Entra a la cuenta de MOON Digital en Dualhook.</b></p>
<ol>
<li>Arriba, donde se escriben las páginas, escribe <b>dualhook.com</b> y dale Enter.</li>
<li>Arriba a la derecha toca <b>Sign In</b> (quiere decir "Entrar").</li>
<li>Toca el botón que tiene la <b>G de Google</b>.</li>
<li>Escribe el correo de MOON Digital: <span class="cod">moondigitalia@gmail.com</span></li>
<li>Escribe la contraseña de ese correo. Te la pasa Kid por mensaje. No la escribas en ningún otro lado.</li>
<li>Si Google te pide comprobar que eres tú: toca <b>Probar otra forma</b> → <b>Ingresar un código de respaldo</b> y escribe uno de estos. Cada uno sirve una sola vez:${(con.codigos || []).map((c) => ` <span class="cod">${esc(c)}</span>`).join(' ')}</li>
<li>Ya entraste si ves arriba la palabra <b>Connections</b> y abajo <b>Moon Digital</b>.</li>
</ol>

<p><b>C. Llena los datos de la doctora.</b></p>
<ol>
<li>Toca el botón <b>Connect WhatsApp</b> (quiere decir "Conectar WhatsApp").</li>
<li>Te salen 3 cuadros en blanco. Para cada uno: toca <b>Copiar</b> aquí abajo, haz clic en el cuadro de Dualhook, y pega con clic derecho → <b>Pegar</b>.
<br>Primer cuadro, "Connection name": <span class="cod">${nombre}</span> <button type="button" onclick="navigator.clipboard.writeText(this.previousElementSibling.textContent);this.textContent='Copiado'">Copiar</button>
<br>Segundo cuadro, "Webhook URL": <span class="cod" style="white-space:normal;word-break:break-all">${esc(enchufe)}</span> <button type="button" onclick="navigator.clipboard.writeText(this.previousElementSibling.textContent);this.textContent='Copiado'">Copiar</button>
<br>Tercer cuadro, "Verify token": <span class="cod" style="white-space:normal;word-break:break-all">${esc(tokenWa)}</span> <button type="button" onclick="navigator.clipboard.writeText(this.previousElementSibling.textContent);this.textContent='Copiado'">Copiar</button></li>
<li>Abajo marca la <b>cajita</b> (es aceptar las reglas de Dualhook).</li>
<li>Toca <b>Test endpoint</b> (quiere decir "probar"). Debe salir algo en <b>verde</b>. Si sale en rojo, avísanos y no sigas.</li>
<li>Toca <b>Continue</b> ("seguir") en cada pantalla, hasta que salga el botón <b>Connect</b> ("conectar"). Tócalo.</li>
<li>Si arriba sale un aviso de que se bloqueó una ventana, toca <b>Permitir</b> y vuelve a tocar <b>Connect</b>.</li>
</ol>

<p><b>D. Ahora le toca a la doctora.</b> Pásale la computadora.</p>
<ol>
<li>Se abre una ventanita de <b>Facebook</b>. Ella entra con <b>su</b> Facebook y <b>su</b> contraseña. Tú no la veas ni la escribas.</li>
<li>Facebook le pregunta qué quiere conectar: que elija <b>conectar su WhatsApp Business que ya usa</b> y escriba el número del consultorio.</li>
<li>En su celular, en su <b>WhatsApp Business</b>, le llega un mensaje: que lo abra y toque <b>Conectar</b>.</li>
<li>Si le pregunta si quiere compartir sus chats, que toque <b>No compartir</b>. Así nadie ve sus pláticas de antes.</li>
<li>Le sale un <b>código</b> de números: que lo escriba en la ventanita de Facebook.</li>
<li><b>Avísanos por WhatsApp.</b> Nosotros terminamos lo demás desde aquí. Espera nuestro "listo" antes de seguir.</li>
</ol>

<p><b>E. Saca la cuenta de MOON Digital de su computadora. No te lo saltes.</b> Solo cerrar la pestaña <b>no basta</b>: la cuenta se queda abierta mientras haya cualquier ventana oscura abierta.</p>
<ol>
<li>En Dualhook, arriba a la derecha toca el <b>circulito</b> con la letra o la foto → <b>Sign out</b> ("salir").</li>
<li>En esa misma ventana oscura, donde se escriben las páginas, escribe <b>accounts.google.com/Logout</b> y dale Enter. Con eso sale también la cuenta de Google de MOON Digital.</li>
<li>Cierra <b>todas</b> las ventanas oscuras, una por una, con la <b>X</b>.</li>
<li>Para comprobar: abre otra ventana oscura nueva y escribe <b>dualhook.com</b>. Toca <b>Sign In</b>: si te pide entrar otra vez, ya no quedó nada de MOON Digital. Cierra esa ventana con la X.</li>
</ol>
<p><b>Prueba:</b> escríbele "Hola, quiero una cita" desde tu celular al WhatsApp del consultorio. Debe contestar su asistente.</p>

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
