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
  res.status(200).send(require('./_pagina-moon.js')(`Conexión de ${nombre}`, 'Esta es tu guía para dejar lista a la asistente que contesta las llamadas y el WhatsApp del consultorio' + (neg.asistente ? ' (se llama ' + esc(neg.asistente) + ')' : '') + '. Son ' + (neg.asistente ? 'cinco' : 'seis') + ' pasos. Hazlos en orden, uno por uno. Cada paso termina con una prueba: si la prueba sale bien, pasas al siguiente; si sale mal, avísanos por WhatsApp antes de seguir.', `
<h2><span class="n">1</span>Que las llamadas lleguen a su asistente</h2>
<p><b>Qué vamos a hacer:</b> que las llamadas al consultorio las conteste su asistente. Para eso se marca un código en el teléfono del consultorio, como si marcaras un número. Cuando la doctora quiera contestar ella misma, lo hace desde su panel con el botón de pausar (paso 4): así las llamadas le llegan a su celular.</p>
<p>Pregúntale a la doctora: <b>"¿El número del consultorio es un celular o un teléfono fijo de casa?"</b></p>
${urgencias ? `<p class="nota">Si te dice que el número del consultorio es su celular personal (<b>${urgencias}</b>), detente y avísanos antes de seguir. A ese celular su asistente le pasa las urgencias, y no pueden ser el mismo.</p>` : ''}
<p><b>Si es celular:</b> toma ese celular, abre donde se marcan los números (el teclado de llamar), escribe esto tal cual y toca el botón verde de llamar:</p>
<p><span class="cod">**21*${esc(destino)}#</span></p>
<p>Sale un mensajito en la pantalla que dice que el desvío quedó activado. Ciérralo.</p>
<p><b>Si es fijo:</b> descuelga el teléfono, espera a que suene el tono y marca esto:</p>
<p><span class="cod">*21*${esc(destino)}</span></p>
<p>Si se escucha un tono de confirmación o una grabación, cuelga. Si no pasa nada, avísanos: algunos fijos de Telmex necesitan que se active primero un servicio que se llama "Sígueme".</p>
<p><b>Prueba:</b> desde <b>tu</b> celular, llama al número del consultorio. Debe contestar su asistente. Si contesta, sigue al paso 2.</p>
<p class="nota">Si algún día la doctora quiere que las llamadas le vuelvan a sonar solo a ella: en celular se marca <span class="cod">##21#</span> y en fijo <span class="cod">#21#</span>.</p>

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
<p><b>Qué vamos a hacer:</b> cada cita que aparte su asistente se anota sola en el calendario de Google de la doctora, y su asistente no ofrece horas en las que la doctora ya tiene algo.</p>
<p>${cfg.calendario ? '<b>Su calendario ya está conectado.</b> No tienes que hacer nada aquí: sigue al paso siguiente. Solo si ella quiere usar otro calendario, toca el botón y repite.' : 'Se hace en <b>la computadora de la doctora</b>, en una ventana <b>normal</b> (no la oscura de incógnito), donde ella ya tenga abierto <b>su</b> correo de Google. Toca el botón: te lleva a una página con 3 pasos cortos, explicados para ella. Puedes leérselos o hacerlos tú con ella al lado.'}</p>
<p><a class="boton" href="${esc(calLink)}">Conectar su calendario</a></p>
<p><b>Prueba:</b> la misma página te dice <b>"Listo, quedó conectado"</b> en verde. Si dice algo en rojo, avísanos.</p>

${neg.asistente ? '' : `<h2><span class="n">4</span>El nombre de su asistente</h2>
<p>Pregúntale a la doctora cómo quiere que se llame su asistente (por ejemplo, un nombre de mujer o de hombre que le guste) y mándanoslo por WhatsApp. Lo cambiamos en ese momento.</p>
`}
<h2><span class="n">${neg.asistente ? 4 : 5}</span>Su panel</h2>
<p><b>Qué es:</b> una página para la doctora, como una app, donde ve todo lo que hace su asistente: las citas que esperan su "sí" (las confirma o las suelta con un toque), sus próximas citas y los recados, con las urgencias primero.</p>
<ol>
<li>Mándale este link a <b>su celular</b> por WhatsApp y que lo abra: <span class="cod" style="white-space:normal;word-break:break-all">${esc(require('./recepcion-panel.js').link(cliente))}</span> <button type="button" onclick="navigator.clipboard.writeText(this.previousElementSibling.textContent);this.textContent='Copiado'">Copiar</button></li>
<li>Que toque <b>Acceder con Google</b> y elija <b>el mismo correo</b> que usó en el paso 3 del calendario.</li>
<li>Que lo guarde en la pantalla de su celular, para abrirlo como una app:
<br><b>iPhone:</b> abajo, el cuadrito con flecha hacia arriba → <b>Agregar a inicio</b>.
<br><b>Android:</b> arriba, los 3 puntitos → <b>Agregar a pantalla principal</b>.
<br>La primera vez que lo abra desde ahí le puede pedir entrar otra vez: es normal, solo esa vez.</li>
</ol>
<p class="nota">Si no la deja entrar (por ejemplo, porque el calendario no se pudo conectar), mándanos su correo de Google y le damos permiso en ese momento.</p>
<p><b>Prueba:</b> ella ve su panel con el nombre del consultorio arriba.</p>


<h2><span class="n">${neg.asistente ? 5 : 6}</span>Prueba final</h2>
<p>Esto revisa que todo funciona junto.</p>
<ol><li>Desde <b>tu</b> celular, llama al número del consultorio, deja que conteste su asistente y pídele una cita.</li>
<li>Desde <b>tu</b> celular, escríbele por WhatsApp al consultorio y pide otra cita.</li>
<li>En el celular de la doctora, abre su panel: ahí deben aparecer las dos citas.</li>
<li><b>Avísanos por WhatsApp</b>. Nosotros revisamos que también estén en su calendario y borramos esas dos citas de prueba.</li></ol>`));
};
module.exports.firma = firma;
