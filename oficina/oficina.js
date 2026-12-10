// OFICINA MOON (13-nov-2026): el mapa con los monitos es la pantalla de inicio del Tablero, en la MISMA página.
// Vive encerrada en su propia caja (sombra): sus estilos no tocan al Tablero ni el Tablero a ella.
// Lo que es para trabajar (CRM, citas, fichas, cuenta…) son las pantallas del Tablero: se abren encima con T.abrir().
// Cambiar este archivo no mueve el mapa: el dibujo vive en piel.js, intacto.
window.Oficina = (function () {
'use strict';
const CSS = `
/* OFICINA MOON — paso 1 (sistemas). La piel 3D se pone encima después sin tocar esto.
   REGLAS (las mide el juez de la oficina en todas las pantallas):
   1. Nada se mueve con el teclado: la página mide lo que mide la pantalla, nunca lo que deja el teclado.
   2. Ningún texto se tapa ni se corta: en el mapa cada texto vive dentro de su cuarto y se acomoda solo (crece con
      el zoom: para leer de cerca, se acerca); en el panel, el texto se parte en renglones, nunca se sale.
   3. Nítido en cualquier zoom: el mapa se vuelve a dibujar a su tamaño real al soltar los dedos.
   4. El mapa es para mirar (mapa + información); lo que es para trabajar (CRM, Librería) usa la pantalla completa.
      Las alertas solo viven en el mapa.
   5. Un toque, una acción.
   6. Nada aparece de golpe: cada vista entra ya lista, con un fundido corto. */
:host{
  --fondo:#16161a; --piso:#1e2b2d; --cuarto:#2b2b33; --linea:#3a3a43; --tinta:#f3f2ee; --suave:#b4b3bb;
  --verde:#3ccf7a; --amarillo:#f2c230; --rojo:#ef4b4b; --naranja:#ff7a1a; --azul:#8fb6ff;
  --alto:100vh; --t:160ms;
}
[hidden]{display:none!important}
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
#raiz{height:100%;overflow:hidden;background:var(--fondo);color:var(--tinta);
  font:700 16px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;overscroll-behavior:none;-webkit-text-size-adjust:100%}
button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;text-align:inherit}
input{font:inherit;font-size:16px}
a{color:var(--azul)}
small{font-size:15px;font-weight:600}
.vista{position:absolute;left:0;top:0;width:100%;height:var(--alto);background:var(--fondo);transition:opacity var(--t) ease}
.vista.sale{opacity:0;pointer-events:none}

/* ---------- Mapa + información ---------- */
#mapa{display:grid;grid-template-rows:minmax(0,1fr) minmax(0,1fr);grid-template-columns:minmax(0,1fr)}
@media (min-aspect-ratio:1/1) and (min-width:640px){#mapa{grid-template-rows:minmax(0,1fr);grid-template-columns:minmax(0,1fr) minmax(320px,38%)}}
#oficina{position:relative;overflow:hidden;touch-action:none;background:var(--piso);cursor:grab;user-select:none;-webkit-user-select:none}
#mundo{position:absolute;left:0;top:0;width:1200px;height:800px;transform-origin:0 0}
#mundo.mueve{will-change:transform}
.cuarto{position:absolute;background:var(--cuarto);border-radius:22px;padding:14px 16px;display:flex;flex-direction:column;gap:10px;overflow:hidden}
.cuarto.sel{box-shadow:inset 0 0 0 3px var(--tinta)}
.cuarto.gris{background:#26262b}
.cuarto.cerrado{background:#1b1b20}
.cuarto h3{font-size:20px;font-weight:900}
.cuarto .gente{display:flex;flex-wrap:wrap;gap:8px;align-content:flex-start}
.mono{display:inline-flex;align-items:center;gap:7px;padding:5px 12px 5px 7px;border-radius:16px;background:#3a3a44;font-size:17px;max-width:100%}
.mono span.n{min-width:0;overflow-wrap:anywhere}
.mono.muerto{background:#2e2e33;color:var(--suave)}
.mono.fuera{opacity:.45}
.claude{background:var(--naranja);color:#141414;padding:7px 12px;border-radius:16px;font-size:17px;overflow-wrap:anywhere}
.cuarto p{font-size:16px;color:var(--suave)}
.luz{display:inline-block;width:13px;height:13px;border-radius:50%;flex:none}
.verde{background:var(--verde)} .amarillo{background:var(--amarillo)} .rojo{background:var(--rojo)} .gris{background:#6b6b73}
/* Piel 3D: los nombres solo aparecen cuando ya se pueden leer (nivel de acercamiento) */
#mundo svg .nom{display:none}
#mundo.leer svg .nom{display:inline}
#mundo svg [data-c],#mundo svg [data-a]{cursor:pointer}
.suena{animation:suena .9s ease-in-out 6}
#mundo.mueve .suena{animation-play-state:paused}   /* mientras se mueve el mapa no se vuelve a pintar todo por el teléfono */
@keyframes suena{0%,60%,100%{transform:rotate(0)}10%,30%,50%{transform:rotate(-14deg)}20%,40%{transform:rotate(14deg)}}
.globo{background:#ff7a1a;color:#141414;font:800 12px/1.25 system-ui,sans-serif;padding:6px 9px;border-radius:12px;display:inline-block;max-width:200px}
#hud{position:absolute;right:8px;top:8px;display:flex;gap:6px;pointer-events:none}
#hud span{background:#000b;padding:4px 10px;border-radius:12px;font-size:14px}

#info{display:flex;flex-direction:column;min-height:0;border-top:2px solid var(--linea)}
@media (min-aspect-ratio:1/1) and (min-width:640px){#info{border-top:0;border-left:2px solid var(--linea)}}
.cab{display:flex;align-items:center;gap:10px;padding:10px 14px;min-height:52px;border-bottom:1px solid #2a2a31}
.cab h2{font-size:18px;font-weight:900;flex:1;min-width:0;overflow-wrap:anywhere}
.cuerpo{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:4px 14px 18px;-webkit-overflow-scrolling:touch;overflow-wrap:anywhere}
.fila{display:block;width:100%;padding:10px 0;border-bottom:1px solid #2a2a31}
.fila small{display:block;color:var(--suave);font-size:15px;font-weight:600}
.acciones{display:flex;gap:10px;margin:6px 0 4px;flex-wrap:wrap}
.accion{flex:1 1 0;min-width:140px;text-align:center;padding:12px 14px;border-radius:999px;background:var(--azul);color:#101317;font-weight:800;font-size:16px;text-decoration:none}
.accion+.accion{background:#2a2a31;color:#f3f2ee}
.contexto{margin:10px 0 6px;font-size:16px;line-height:1.45;font-weight:600;color:#e9e8e3}
.contexto.chico{font-size:14px;color:var(--suave);margin-top:4px}
.titulo{font-size:14px;color:var(--suave);margin:14px 0 2px;letter-spacing:.03em}
.vida{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:10px;align-items:baseline;padding:8px 0}
.vida small{color:var(--suave);font-size:15px;font-weight:600}
.barra{grid-column:1/-1;height:10px;border-radius:5px;background:#2a2a31;overflow:hidden;margin-top:5px}
.barra i{display:block;height:100%;border-radius:5px}
.aviso{color:var(--amarillo)}
.etq{display:inline-block;font-size:14px;padding:2px 9px;border-radius:10px;background:#33333b;color:var(--suave);margin-right:4px}
.etq.cli{background:#1f3357;color:var(--azul)}
.alerta{color:var(--rojo)}

/* ---------- Pantalla completa (trabajar) ---------- */
#herramienta{display:flex;flex-direction:column;background:var(--fondo)}
#volver{color:var(--azul);font-weight:800;padding:6px 4px;white-space:nowrap}
.escribe{display:flex;gap:8px;padding:10px 14px;border-bottom:1px solid #2a2a31}
.escribe input{flex:1;min-width:0;background:#24242b;border:0;border-radius:14px;padding:12px 14px;color:var(--tinta);outline:none}
.escribe button{background:var(--tinta);color:#141414;border-radius:14px;padding:0 16px;font-weight:900}
.msj{padding:10px 12px;border-radius:14px;margin:8px 0;background:#24242b;white-space:pre-wrap}
.msj.yo{background:#33333b;color:var(--suave)}
#raiz{position:relative;width:100%;height:var(--alto)}
button.fila{text-align:left;position:relative;padding-right:30px}
button.fila::after{content:'›';position:absolute;right:4px;top:50%;transform:translateY(-50%);color:var(--azul);font-size:28px;font-weight:700;line-height:1}
#aResumen{padding-right:0}
#aResumen::after{content:none}
.fila.mas{color:var(--azul);font-weight:800}
`;
const CUERPO = `
<div id="mapa" class="vista" hidden>
  <div id="oficina"><div id="mundo"></div><div id="hud"></div></div>
  <section id="info"><div class="cab"><h2 id="infoT"></h2></div><div class="cuerpo" id="infoC"></div></section>
</div>
<div id="herramienta" class="vista" hidden>
  <div class="cab"><button id="volver">‹ Oficina</button><h2 id="herrT"></h2></div>
  <form class="escribe" id="escribe" autocomplete="off"><input id="texto" enterkeyhint="send" maxlength="600"><button>Preguntar</button></form>
  <div class="cuerpo" id="herrC"></div>
</div>
`;
let host = null, raiz = null, T = null, listo = false, quiere = false;
// Lo que tarda (el estado de la oficina y los monitos) se pide al abrir la página, junto con los datos del Tablero:
// así el mapa sale al mismo tiempo que todo lo demás.
let previo = null;
// Lo último que se vio se guarda en el aparato: al volver a abrir, el mapa sale al instante y lo nuevo llega por detrás.
const COPIA = 'oficina.moon.copia';
function preparar(pide) { if (!previo) previo = { estado: pide('/api/oficina', 'estado'), piel: window.Piel && Piel.cargar && !Piel.cargado ? Piel.cargar() : null }; }
const visible = () => host && !host.hidden;
function montar(h, puente) {
  host = h; T = puente;
  raiz = host.attachShadow({ mode: 'open' });
  raiz.innerHTML = `<style>${CSS}</style><div id="raiz">${CUERPO}</div>`;
  codigo();
}
let codigo = function () {

const $ = s => raiz.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const oficina = (a, d) => T.pide('/api/oficina', a, d);
const NOMBRE = { kid: 'Kid', daniel: 'Papá', dan: 'Dan' };

// ---------- Regla 1: la página mide lo que mide la pantalla; el teclado nunca la cambia ----------
// Solo se vuelve a medir cuando cambia el ANCHO (girar el aparato o cambiar la ventana), nunca por el teclado.
let anchoMedido = 0;
function medir() {
  if (window.innerWidth === anchoMedido) return false;
  anchoMedido = window.innerWidth;
  host.style.setProperty('--alto', window.innerHeight + 'px');
  return true;
}
medir();
addEventListener('resize', () => { if (medir() && visible()) ajustarVista(); });

function mostrar(id) {
  // Como en el Tablero: la vista nueva ya está completa DEBAJO y la anterior se desvanece ENCIMA.
  // Nunca se aparece "desde transparente" (eso se ve como parpadeo).
  const nueva = raiz.getElementById(id);
  const vieja = ['mapa', 'herramienta'].map(v => raiz.getElementById(v)).find(e => e !== nueva && !e.hidden);
  nueva.hidden = false; nueva.style.zIndex = 1;
  if (!vieja) return;
  vieja.style.zIndex = 2; vieja.classList.add('sale');
  setTimeout(() => { vieja.hidden = true; vieja.classList.remove('sale'); vieja.style.zIndex = ''; }, 170);
}

// ---------- Datos ----------
let O = null, C = null, sel = { tipo: 'resumen' }, reloj = null;
async function cargar() {
  const pedido = previo && previo.estado; if (previo) previo.estado = null;
  let a = await (pedido || oficina('estado'));
  if (!a.ok && pedido) a = await oficina('estado');   // lo que se pidió al abrir pudo ser con una sesión vieja: una vez más
  if (a.ok) { O = a.oficina; try { localStorage.setItem(COPIA, JSON.stringify(O)); } catch (e) {} }
  C = T.D();
  // Lo que se está usando no se toca: el mapa se refresca solo si está a la vista y no hay nada abierto encima.
  if (visible() && !$('#mapa').hidden) { dibujarMundo(); pintarInfo(true); }
}
addEventListener('popstate', () => {
  if (!visible() || (history.state && history.state.capa)) return;   // las pantallas del Tablero las regresa el Tablero
  const h = history.state || {};
  if (h.herramienta) abrirHerramienta(h.herramienta, h.tel, true);
  else if (O && $('#mapa').hidden) { mostrar('mapa'); dibujarMundo(); pintarInfo(true); ajustarVista(); }
});

// ---------- Alertas: solo en el mapa ----------
function alertas() {
  if (!O) return [];
  const l = [];
  // Cada alerta trae su porqué: qué está pasando y qué conviene hacer (cualquiera la entiende sin preguntar).
  const A = (t, por) => { const x = new String(t); x.por = por; return x; };
  ((O.asistentes && O.asistentes.lista) || []).forEach(a => { if (a.estado === 'rojo') l.push(A(a.nombre + ': ' + (a.nota || 'falla'), 'Este asistente está fallando y la gente que le escribe puede quedarse sin respuesta. Pídele a Claude que lo revise.')); });
  // Un cliente que paga (en la Oficina) y que no está en el CRM no sale en el buscador del Archivero ni tiene ficha (23-nov-2026: pasó con Quálitas).
  { const sa = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const crm = ((C && C.personas) || []).map(p => sa(p.negocio + ' ' + p.nombre));
    ((O.asistentes && O.asistentes.lista) || []).filter(a => a.tipo === 'cliente' && a.de && C && C.personas).forEach(a => {
      const pal = sa(a.de).split(/\s+/).filter(w => w.length > 3);
      if (pal.length && !crm.some(c => pal.some(w => c.includes(w)))) l.push(A(a.de + ': no está en el CRM', 'Es un cliente que paga, pero no tiene ficha: sus archivos no se pueden subir al Archivero. Pídele a Claude que lo dé de alta.'));
    }); }
  ((O.tareas && O.tareas.lista) || []).forEach(t => { const tarde = t.siguiente && Date.now() - Date.parse(t.siguiente) > 2 * 3600e3;
    if (t.resultado !== 'bien' || tarde) l.push(A('Robot con falla: ' + t.nombre, (tarde ? 'Le tocaba trabajar y no ha corrido.' : 'La última vez que trabajó algo le salió mal.') + ' Mientras no se arregle, lo que hace ese robot no se está haciendo. Pídele a Claude que lo revise.')); });
  ((O.suscripciones && O.suscripciones.lista) || []).forEach(s => { if (s.color === 'rojo') l.push(A(s.nombre + (s.faltan < 0 ? ': se pasó la fecha de pago' : ': se cobra ' + (s.faltan === 0 ? 'hoy' : s.faltan === 1 ? 'mañana' : 'en ' + s.faltan + ' días')), 'Es un servicio que pagamos cada mes. Revisa que haya saldo en la tarjeta o decide si todavía lo necesitamos.')); });
  if (O.publicaciones && O.publicaciones.fallidas) l.push(A(O.publicaciones.fallidas + ' publicaciones fallaron hoy', 'Un cambio a una página no se subió a internet: la página sigue con la versión anterior.'));
  (O.correcciones || []).forEach(c => l.push(A(c.cliente + ': ' + c.n + (c.n === 1 ? ' corrección' : ' correcciones') + ' por resolver', 'El cliente marcó en su panel un mensaje de su asistente que no le gustó y escribió qué debió hacer. Pídele a Claude que lo corrija; al terminar, el cliente ve "Ya lo corregimos" en su panel.')));
  if (O.medicionAtrasada) l.push(A('La medición de cada hora no ha corrido', 'El robot que llena esta oficina no ha trabajado: los números que ves pueden ser viejos.'));
  return l;
}

// ---------- El mundo: cada texto vive dentro de su cuarto y se acomoda solo ----------
const CUARTOS = [
  { id: 'recepcion', t: 'Recepción · Jason', x: 20, y: 20, w: 260, h: 170 },
  { id: 'clientes', t: 'Clientes que pagan', x: 300, y: 20, w: 560, h: 330 },
  { id: 'demos', t: 'Demos', x: 880, y: 20, w: 300, h: 230 },
  { id: 'cubiculos', t: 'Cubículos', x: 20, y: 210, w: 260, h: 230 },
  { id: 'robots', t: 'Robots', x: 880, y: 270, w: 300, h: 200 },
  { id: 'crm', t: 'CRM', x: 300, y: 370, w: 270, h: 200, herramienta: 'crm' },
  { id: 'libreria', t: 'Librería', x: 590, y: 370, w: 270, h: 200, herramienta: 'libreria' },
  { id: 'crea', t: 'Crea tu recepcionista', x: 20, y: 460, w: 260, h: 110, herramienta: 'crea' },
  { id: 'gris', t: 'Cuarto gris', x: 300, y: 590, w: 560, h: 190 },
  { id: 'oracion', t: 'Oración', x: 880, y: 490, w: 140, h: 290 },
  { id: 'cerrado', t: 'Archivero', x: 1040, y: 490, w: 140, h: 290 },
];
function dibujarMundo() {
  if (!O) return;
  if (window.Piel) {
    const luz = new URLSearchParams(location.search).get('luz');
    const hora = luz === 'morada' ? 21 : luz === 'amarilla' ? 15 : luz === 'mostaza' ? 9 : (O.ahora ? O.ahora.hora : 12);
    O.porAtender = alertas().length; O.nuevos = nuevos().length;
    const r = Piel.dibuja(O, C, sel, hora);
    const cambio = MUNDO.w !== r.ancho; MUNDO.w = r.ancho; MUNDO.h = r.alto; MUNDO.mono = r.monito;
    const m = $('#mundo'); m.style.width = r.ancho + 'px'; m.style.height = r.alto + 'px'; m.innerHTML = r.svg;
    Piel.vida(m, O, C);   // los monitos siguen donde iban aunque se vuelva a dibujar
    if (Piel.cargar && !Piel.cargado) Piel.cargar().then(() => Piel.cargado && dibujarMundo());   // si la lista falló al abrir, se vuelve a pedir
    if (cambio) ajustarVista();
    const al = alertas().length;
    $('#hud').innerHTML = `<span>Semana $${(O.gasto || {}).usd7d || 0}</span>` + (al ? `<span class="alerta">● ${al}</span>` : '');
    return;
  }
  const as = (O.asistentes && O.asistentes.lista) || [];
  const mono = (a, clase) => `<span class="mono ${clase || ''}" data-a="${esc(a.id)}"><span class="luz ${a.estado || 'gris'}"></span><span class="n">${clase === 'muerto' ? '✕✕ ' : ''}${esc(a.nombre)}${a.platicas7d ? ' · ' + a.platicas7d : ''}</span></span>`;
  const ult = O.actividad && O.actividad.lineas && O.actividad.lineas[0];
  const ll = (C && C.llamadas) || [], hoy = ll.filter(l => Date.now() - Date.parse(l.fecha) < 864e5).length;
  const dentro = {
    recepcion: `<div class="gente">${as.filter(a => a.id === 'jason').map(a => mono(a)).join('')}</div><p>${hoy} llamada${hoy === 1 ? '' : 's'} hoy</p>`,
    clientes: `<div class="gente">${as.filter(a => a.tipo === 'cliente').map(a => mono(a)).join('')}</div>${ult ? `<div class="claude">🤖 ${esc(ult.texto)}</div>` : ''}`,
    demos: `<div class="gente">${as.filter(a => a.tipo === 'demo').map(a => mono(a)).join('')}</div>`,
    cubiculos: `<div class="gente">${(O.cubiculos || []).map(u => `<span class="mono${u.presente ? '' : ' fuera'}"><span class="luz ${u.presente ? 'verde' : 'gris'}"></span><span class="n">${NOMBRE[u.id]}${u.presente ? '' : ' · silla vacía'}</span></span>`).join('')}</div>`,
    robots: `<div class="gente">${((O.tareas && O.tareas.lista) || []).map(t => `<span class="mono"><span class="luz ${t.resultado !== 'bien' ? 'rojo' : 'verde'}"></span><span class="n">🤖</span></span>`).join('')}</div>`,
    crm: `<p>${((C && C.personas) || []).length} personas</p>`,
    libreria: `<div class="gente"><span class="mono"><span class="luz verde"></span><span class="n">Jason</span></span></div><p>${O.libreria.hoy} de ${O.libreria.tope} preguntas hoy</p>`,
    crea: '',
    gris: `<div class="gente">${as.filter(a => a.tipo === 'dijo_no' || a.tipo === 'archivado' || a.id === 'donde').map(a => mono(a, 'muerto')).join('')}</div>`,
    oracion: `<div class="gente"><span class="mono"><span class="n">Jesús</span></span></div>`,
    cerrado: `<p>Pruebas y copias (${as.filter(a => ['prueba', 'base', 'copia'].includes(a.tipo) && a.id !== 'donde').length})</p>`,
  };
  $('#mundo').innerHTML = CUARTOS.map(c => `<div class="cuarto${c.id === 'gris' ? ' gris' : ''}${c.id === 'cerrado' ? ' cerrado' : ''}${sel.cuarto === c.id ? ' sel' : ''}" data-c="${c.id}" style="left:${c.x}px;top:${c.y}px;width:${c.w}px;height:${c.h}px"><h3>${esc(c.t)}</h3>${dentro[c.id]}</div>`).join('');
  const al = alertas().length;
  $('#hud').innerHTML = `<span>Semana $${(O.gasto || {}).usd7d || 0}</span>` + (al ? `<span class="alerta">● ${al}</span>` : '');
}

// ---------- Zoom y arrastre solo en el mapa ----------
const vista = { x: 0, y: 0, z: 1 };
const MUNDO = { w: 1200, h: 800, mono: 0 };   // con la piel 3D, toma las medidas de su dibujo
const dedos = new Map(); let movido = false, ini = null, nitido = null;
function aplicar() {
  const m = $('#mundo'); m.classList.add('mueve');
  m.style.transform = `translate(${vista.x}px,${vista.y}px) scale(${vista.z})`;
  m.classList.toggle('leer', vista.z * 12 >= 11);
  // Regla 3: al detenerse, el navegador vuelve a pintar a tamaño real (nada borroso al acercar).
  clearTimeout(nitido); nitido = setTimeout(() => m.classList.remove('mueve'), 150);
}
function ajustarVista() {
  const r = $('#oficina').getBoundingClientRect(); if (!r.width) return;
  vista.z = Math.min(r.width / MUNDO.w, r.height / MUNDO.h); vista.x = (r.width - MUNDO.w * vista.z) / 2; vista.y = (r.height - MUNDO.h * vista.z) / 2; aplicar();
}
function zoomEn(px, py, nuevo) {
  // Lo más lejos: la oficina completa. Lo más cerca: un monito de 160 px de alto (con la piel) o 6 veces la vista completa.
  const r = $('#oficina').getBoundingClientRect(), min = Math.min(r.width / MUNDO.w, r.height / MUNDO.h);
  const max = MUNDO.mono ? 160 / MUNDO.mono : Math.max(min * 6, 1.5);
  nuevo = Math.max(min, Math.min(Math.max(max, min), nuevo));
  vista.x = px - (px - vista.x) * nuevo / vista.z; vista.y = py - (py - vista.y) * nuevo / vista.z; vista.z = nuevo; aplicar();
}
const of = $('#oficina');
of.addEventListener('pointerdown', e => { if (window.Piel && Piel.pausa) Piel.pausa(true); of.setPointerCapture(e.pointerId); dedos.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }); if (dedos.size === 1) movido = false; ini = null; });
of.addEventListener('pointermove', e => { if (dedos.size && window.Piel && Piel.pausa) Piel.pausa(true);
  const d0 = dedos.get(e.pointerId); if (!d0) return;
  const ax = d0.x, ay = d0.y; d0.x = e.clientX; d0.y = e.clientY;
  const r = of.getBoundingClientRect();
  if (dedos.size === 1) {
    if (Math.abs(e.clientX - d0.x0) + Math.abs(e.clientY - d0.y0) > 6) movido = true;
    if (movido) { vista.x += e.clientX - ax; vista.y += e.clientY - ay; aplicar(); }
  } else if (dedos.size === 2) {
    const [a, b] = [...dedos.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top;
    if (ini) { zoomEn(cx, cy, vista.z * d / ini.d); vista.x += cx - ini.cx; vista.y += cy - ini.cy; aplicar(); }
    ini = { d, cx, cy }; movido = true;
  }
});
const suelta = e => { dedos.delete(e.pointerId); ini = null; if (!dedos.size && window.Piel && Piel.pausa) Piel.pausa(false); };
// El toque se atiende en "click" (después de soltar el dedo): si se atendiera al soltar, el "click" que el celular
// manda justo después caería sobre la pantalla nueva y abriría otra cosa sin querer.
of.addEventListener('click', e => { if (!movido) tocar(e.clientX, e.clientY); });
of.addEventListener('pointerup', suelta); of.addEventListener('pointercancel', suelta);
of.addEventListener('wheel', e => { e.preventDefault(); const r = of.getBoundingClientRect(); zoomEn(e.clientX - r.left, e.clientY - r.top, vista.z * Math.exp(-e.deltaY * 0.0015)); }, { passive: false });


// Un toque: el monito que está ahí; si no, el cuarto.
function tocar(cx, cy) {
  let el = raiz.elementFromPoint ? raiz.elementFromPoint(cx, cy) : null; if (el && !raiz.contains(el)) el = null;   // Safari a veces contesta con algo de afuera
  const m = el && el.closest('[data-a]'), c = el && el.closest('[data-c]');
  if (m && m.dataset.a === 'claude') return elegir({ tipo: 'cubiculos', cuarto: 'cubiculos' });   // el robot naranja: lo último que pasó
  if (m && /^equipo-/.test(m.dataset.a)) return elegir({ tipo: 'cubiculos', cuarto: 'cubiculos' });
  if (m && m.dataset.a === 'jason') return elegir({ tipo: 'recepcion', cuarto: 'recepcion' });   // Jason: lo útil de Jason (llamarle, sus citas y llamadas)
  if (m && /^robot-/.test(m.dataset.a)) return elegir({ tipo: 'robot', i: Number(m.dataset.a.slice(6)), cuarto: 'robots' });   // cada robot dice qué hace
  let cid = c ? c.dataset.c : null;
  if (!cid && window.Piel) { const r = of.getBoundingClientRect(); cid = Piel.cuartoEn((cx - r.left - vista.x) / vista.z, (cy - r.top - vista.y) / vista.z); }   // un mueble o el piso: el cuarto que está debajo
  if (!cid) return;
  const cuarto = CUARTOS.find(k => k.id === cid); if (!cuarto) return;
  if (cuarto.herramienta) return abrirHerramienta(cuarto.herramienta);
  if (m) return elegir({ tipo: 'asistente', id: m.dataset.a, cuarto: cuarto.id });
  elegir({ tipo: cuarto.id, cuarto: cuarto.id });
}
function elegir(s) { sel = s; if (window.Piel) dibujarMundo(); else $('#mundo').querySelectorAll('.cuarto').forEach(x => x.classList.toggle('sel', x.dataset.c === s.cuarto)); pintarInfo(); }

// ---------- Información (abajo o a la derecha) ----------
const hace = f => { if (!f) return ''; const m = Math.round((Date.now() - Date.parse(f)) / 6e4); return m < 1 ? 'ahora' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} días`; };
const fechaC = f => f ? new Date(Date.parse(f)).toLocaleString('es-MX', { timeZone: 'America/Cancun', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
const COLOR = { verde: 'var(--verde)', amarillo: 'var(--amarillo)', rojo: 'var(--rojo)', gris: '#6b6b73' };
const liga = p => { if (!p) return ''; const u = /^https:\/\//.test(p) ? p : /^[a-z0-9-]+$/.test(p) ? `https://${p}.vercel.app` : ''; return u ? `<small><a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a></small>` : ''; };
// CONTEXTO (Kid, 13-nov-2026): todo lo que se toca dice qué es y para qué sirve, para que cualquiera lo entienda.
const CONTEXTO_TIPO = { cliente: 'Asistente de un cliente que nos paga: contesta por voz y por texto a la gente de ese negocio.', demo: 'Asistente que hicimos para enseñárselo a un posible cliente; todavía no hay respuesta.', propio: 'Asistente de MOON Digital.', prueba: 'Copia de prueba para probar cambios sin tocar a los de verdad.', copia: 'Copia de prueba para probar cambios sin tocar a los de verdad.', base: 'La plantilla de la que nacen los asistentes nuevos.', archivado: 'Asistente que dejamos de usar; se guarda por si se retoma.', dijo_no: 'Asistente de alguien que dijo que no; se guarda por si se retoma.' };
const LEYENDA = '<p class="contexto chico">La luz de cada uno: verde, todo bien; amarilla, algo que vigilar; roja, está fallando y hay que revisarlo. "Pláticas" son las conversaciones que tuvo en 7 días y "fallas" las que salieron mal.</p>';
function filaAsistente(a, conPara) {
  return `<div class="fila"><span class="luz ${a.estado || 'gris'}"></span> ${esc(a.nombre)} · ${esc(a.de)}${conPara && a.para ? `<small style="color:#e9e8e3">${esc(a.para)}</small>` : ''}<small>${a.platicas7d || 0} pláticas · ${a.fallas7d || 0} fallas · $${a.usd7d || 0} USD en 7 días${a.emergencias === false && (a.tipo === 'cliente' || a.tipo === 'demo') ? ' · sin reglas de emergencia' : ''}</small>${a.nota ? `<small>${esc(a.nota)}</small>` : ''}${liga(a.pagina)}</div>`;
}
function datosLlamada(l) { try { return JSON.parse(l.datos || '{}'); } catch (e) { return {}; } }
// Archivero: lo que se subió (sección "recibido"), lo más nuevo primero; "nuevo" = Claude todavía no lo lee (no tiene resumen).
const recibidos = () => ((C && C.documentos) || []).filter(d => d.seccion === 'recibido').sort((a, b) => String(b.creado || '').localeCompare(String(a.creado || '')));
const nuevos = () => recibidos().filter(d => !d.resumen);
const deQuien = tel => { if (tel === 'moon') return 'MOON'; const p = ((C && C.personas) || []).find(x => x.tel === tel) || {}; return String(p.negocio || p.nombre || 'Sin nombre').replace(/\s*\(.*\)\s*/g, ' ').trim(); };
const ir2 = (ver, titulo, linea, clase) => `<button class="fila${clase ? ' ' + clase : ''}" data-cuarto="cerrado" data-ver="${ver}">${titulo}<small>${linea}</small></button>`;
function pintarInfo(refresco) {
  if (!O) return;
  const k = $('#infoC'), y = refresco ? k.scrollTop : 0;
  const as = (O.asistentes && O.asistentes.lista) || [];
  let t = '', h = '';
  if (sel.tipo === 'resumen') {
    // Al abrir: poco texto (Kid, 13-nov-2026). Lo de cómo va MOON vive en el Archivero (antes Estado), a un toque.
    t = 'Oficina MOON';
    const n = alertas().length, ll = (C && C.llamadas) || [], hoy = ll.filter(l => Date.now() - Date.parse(l.fecha) < 864e5).length;
    const prox = ((C && C.citas) || []).filter(c => Date.parse(c.inicio) > Date.now() - 36e5 && !Number(c.prueba)).length;
    const cli = as.filter(a => a.tipo === 'cliente'), malos = cli.filter(a => a.estado === 'rojo').length;
    const g = O.gasto || {}, nv = nuevos();
    const ir = (cuarto, titulo, linea, clase, ver) => `<button class="fila${clase ? ' ' + clase : ''}" data-cuarto="${cuarto}"${ver ? ` data-ver="${ver}"` : ''}>${titulo}<small>${linea}</small></button>`;
    // Un vistazo corto y en orden (Kid, 13-nov-2026): cada renglón lleva a su cuarto; el detalle largo vive en el Archivero › Cómo va MOON.
    h = '<p class="contexto">Toca cualquier cuarto o monito del mapa y aquí te explico qué es y para qué sirve.</p>'
      + ir('cerrado', n ? `${n} ${n === 1 ? 'cosa' : 'cosas'} por atender` : 'Todo en orden', 'Cómo va MOON: alertas, lo que pagamos y lo que gastan los asistentes.', n ? 'alerta' : '', 'estado')
      + ir('recepcion', `Jason · ${hoy} llamada${hoy === 1 ? '' : 's'} hoy`, prox ? `${prox} cita${prox === 1 ? '' : 's'} próxima${prox === 1 ? '' : 's'} con el asesor` : 'Sin citas próximas')
      + ir('clientes', `Clientes que pagan · ${cli.length}`, malos ? `${malos} con falla: la gente se está quedando sin respuesta` : 'Sus asistentes están contestando bien')
      + (nv.length ? ir('cerrado', `Archivero · ${nv.length} ${nv.length === 1 ? 'archivo nuevo' : 'archivos nuevos'}`, 'Lo que subieron y Claude todavía no lee. Pregúntale: "¿qué hay nuevo?"')
        : ir('cerrado', `Esta semana · $${g.usd7d || 0} USD`, 'Lo que gastaron los asistentes en voz y respuestas.', '', 'estado'));
  } else if (sel.tipo === 'cerrado') {
    // ARCHIVERO (Kid, 23-nov-2026): lo que llega por WhatsApp se sube aquí y no se pierde. Un solo montón: Claude lo lee y lo explica.
    t = 'Archivero';
    const ds = recibidos(), n = alertas().length;
    h = '<p class="contexto">Lo que nos mandan por WhatsApp se guarda aquí, para no perderlo. Luego pregúntale a Claude: "¿qué hay nuevo?".</p>'
      + `<div class="acciones"><button class="accion" data-abre='{"tipo":"archivero"}'>Subir archivos</button></div>`;
    h += '<p class="titulo">Lo último que llegó</p>' + (ds.length ? ds.slice(0, 4).map(d => `<button class="fila" data-abre="${esc(JSON.stringify({ tipo: 'documento', id: d.id, titulo: d.titulo }))}">${d.resumen ? '' : '<span class="etq cli">Nuevo</span> '}${esc(d.titulo)} · ${esc(deQuien(d.tel))}<small>${esc(d.resumen || d.frase || 'Claude todavía no lo lee')} · ${esc(NOMBRE[d.subio] || '')} ${hace(d.creado)}</small></button>`).join('') : '<div class="fila">Todavía no se sube nada.<small>Lo que subas aparece aquí y en la ficha de esa persona.</small></div>');
    h += ir2('estado', n ? `Cómo va MOON · ${n} por atender` : 'Cómo va MOON · todo en orden', 'Alertas, lo que pagamos cada mes y lo que gastan los asistentes.', n ? 'alerta' : '');
  } else if (sel.tipo === 'estado') {
    t = 'Cómo va MOON';
    const al = alertas();
    h += `<p class="contexto">Cómo va el negocio: lo que necesita atención, lo que pagamos cada mes y cuánto gastan los asistentes. Lo llena solo un robot cada hora.</p>`;
    if (al.length) h += `<p class="titulo">Atención</p>` + al.map(x => `<div class="fila alerta">${esc(x)}${x.por ? `<small>${esc(x.por)}</small>` : ''}</div>`).join('');
    const s = (O.suscripciones && O.suscripciones.lista) || [];
    const suma = l => { const o = {}; l.forEach(x => { o[x.moneda] = (o[x.moneda] || 0) + Number(x.monto); }); return Object.entries(o).map(([m, v]) => v.toLocaleString('es-MX', { maximumFractionDigits: 2 }) + ' ' + m).join(' + '); };
    const vida = x => `<div class="vida"><span>${esc(x.nombre)}${x.aviso ? ' 🚨💸' : ''}</span><small>${x.faltan < 0 ? 'vencida' : x.faltan === 0 ? 'hoy' : 'en ' + x.faltan + ' d'}</small><div class="barra"><i style="width:${Math.round(x.nivel * 100)}%;background:${COLOR[x.color]}"></i></div>${x.color !== 'verde' && x.nota ? `<small style="grid-column:1/-1">${esc(x.nota)}</small>` : ''}</div>`;
    const ias = s.filter(x => x.grupo !== 'otra'), otras = s.filter(x => x.grupo === 'otra');
    h += `<p class="titulo">IAs · ${suma(ias)} al mes</p><p class="contexto chico">Las herramientas de inteligencia artificial que pagamos. La barra muestra cuánto falta para el siguiente cobro: verde hay tiempo, amarillo se acerca, rojo es hoy o ya pasó.</p>` + ias.map(vida).join('') + `<p class="titulo">Otras · ${suma(otras)} al mes</p>` + otras.map(vida).join('');
    const g = O.gasto || {}, p = O.publicaciones || {};
    h += `<p class="titulo">Esta semana</p><div class="fila">$${g.usd7d || 0} USD de los asistentes<small>${(g.creditos7d || 0).toLocaleString('es-MX')} créditos de ElevenLabs</small></div>`;
    h += '<p class="titulo">Lo último que pasó</p>' + ((O.actividad && O.actividad.lineas) || []).slice(0, 6).map(l => `<div class="fila">${esc(l.texto)}<small>${esc(l.quien)} · ${hace(l.hora)}</small></div>`).join('');
    h += `<div class="fila">Publicaciones hoy: ${p.total || 0} de ${p.tope || 100}${p.fallidas ? ` · <span class="aviso">${p.fallidas} fallaron</span>` : ''}<small>Medido ${hace((O.medicion || {}).actualizado)}</small></div>`;
  } else if (sel.tipo === 'asistente') {
    const a = as.find(x => x.id === sel.id) || {}; t = a.nombre || 'Asistente';
    h = `<p class="contexto">${esc(a.para || CONTEXTO_TIPO[a.tipo] || 'Un asistente que contesta por voz y por texto.')}</p>` + filaAsistente(a) + LEYENDA;
  } else if (sel.tipo === 'clientes' || sel.tipo === 'demos') {
    t = sel.tipo === 'clientes' ? 'Clientes que pagan' : 'Demos';
    h = `<p class="contexto">${sel.tipo === 'clientes' ? 'Los asistentes de los clientes que ya nos pagan. Cada uno contesta por voz y por texto a la gente de ese negocio, de día y de noche. Si uno se pone en rojo, la gente se está quedando sin respuesta.' : 'Asistentes que hicimos para enseñárselos a un posible cliente. Están sentados esperando: todavía no hay respuesta de ese cliente. Si dice que sí, el asistente pasa a Clientes que pagan.'}</p>` + LEYENDA + as.filter(a => a.tipo === (sel.tipo === 'clientes' ? 'cliente' : 'demo')).map(a => filaAsistente(a, true)).join('');
    const ult = O.actividad && O.actividad.lineas && O.actividad.lineas[0];
    if (sel.tipo === 'clientes') {
      const cl = T.clientes();
      if (cl.length) h += '<p class="titulo">Sus fichas</p><p class="contexto chico">Lo de cada cliente: su contrato, sus documentos y cuánto usa la gente su asistente.</p>' + cl.map(x => `<button class="fila" data-abre="${esc(JSON.stringify({ tipo: 'cliente', tel: x.tel }))}">${esc(x.nombre)}<small>Abrir su ficha</small></button>`).join('');
    }
    if (sel.tipo === 'clientes' && ult) h += `<p class="titulo">Claude ahorita</p><div class="fila">${esc(ult.texto)}<small>${hace(ult.hora)}</small></div>`;
  } else if (sel.tipo === 'recepcion') {
    // Igual que las Llamadas del Tablero: quién (negocio), de qué se trató y cuándo; las de nosotros dicen "Prueba".
    t = 'Jason · recepcionista';
    const jas = as.find(a => a.id === 'jason') || {}, tel = String(jas.telefono || '');
    const telBonito = tel.replace(/^\+52(\d{2})(\d{4})(\d{4})$/, '+52 $1 $2 $3');
    h = '<p class="contexto">Contesta nuestro teléfono, explica qué hacemos y aparta citas con el equipo.</p>';
    if (tel) h += `<p class="contexto chico">Su número: ${esc(telBonito)}</p>`;
    h += `<div class="acciones">${tel ? `<a class="accion" href="tel:${esc(tel)}">Llamar a Jason</a>` : ''}<button class="accion" data-abre='{"tipo":"citas"}'>Citas que apartó</button></div>`;
    const prox = ((C && C.citas) || []).filter(c => Date.parse(c.inicio) > Date.now() - 36e5 && !Number(c.prueba)).slice(0, 2);
    h += '<p class="titulo">Próximas citas</p>' + (prox.length ? prox.map(c => `<button class="fila" data-abre="${esc(JSON.stringify({ tipo: 'cita', id: c.id }))}">${esc(c.negocio || c.nombre || 'Sin nombre')}<small>${fechaC(c.inicio)} · ${esc(c.tipo || c.canal || '')}${c.necesidad ? ' · ' + esc(c.necesidad) : ''}</small></button>`).join('') : '<div class="fila">No hay citas próximas.<small>Cuando Jason aparte una, aparece aquí.</small></div>');
    h += '<p class="titulo">Sus últimas llamadas</p>';
    const ll = ((C && C.llamadas) || []).slice(0, 4);
    h += ll.length ? ll.map(l => { const d = datosLlamada(l); const per = ((C && C.personas) || []).find(p => p.tel === l.quien) || {};
      return `<button class="fila" data-llamada="${esc(String(l.id))}"><span class="etq${Number(l.prueba) ? '' : ' cli'}">${Number(l.prueba) ? 'Prueba' : 'Cliente'}</span> ${esc(per.negocio || d.negocio || per.nombre || d.nombre || 'Sin nombre')}<small>${esc(l.resumen || '')} · ${hace(l.fecha)}</small></button>`; }).join('') + (((C && C.llamadas) || []).length > 4 ? `<button class="fila mas" data-abre='{"tipo":"llamadas"}'>Ver todas las llamadas</button>` : '') : '<p class="fila">Todavía no hay llamadas.</p>';
  } else if (sel.tipo === 'cubiculos') {
    t = 'Equipo';
    h = '<p class="contexto">Las personas de MOON. Cada quien aparece sentado en su cubículo cuando está en su horario. Claude, el monito naranja, es el técnico: camina al cuarto donde está trabajando.</p>' + (O.cubiculos || []).map(u => `<div class="fila"><span class="luz ${u.presente ? 'verde' : 'gris'}"></span> ${NOMBRE[u.id]}<small>${u.de}:00 a ${u.a}:00, lunes a viernes · ${u.presente ? 'en su horario' : 'fuera de horario'}</small></div>`).join('');
    h += '<p class="titulo">Del equipo</p>'
      + `<button class="fila" data-abre='{"tipo":"cuenta"}'>Tu cuenta<small>Tu foto, tu frase, el tamaño de la letra y cerrar sesión.</small></button>`
      + `<button class="fila" data-abre='{"tipo":"equipo"}'>Equipo y embajadores<small>Quién entra a la oficina, los embajadores, sus comisiones y la papelera.</small></button>`
      + `<button class="fila" data-abre='{"tipo":"casa"}'>Hecho en casa<small>Nuestra visión, Jason, la página y la presentación de MOON.</small></button>`;
  } else if (sel.tipo === 'robots') {
    t = 'Robots · tareas solas';
    h = '<p class="contexto">Cada robot es un trabajo que se hace solo, a su hora, sin que nadie lo active: revisar, medir, avisar. Luz verde: le salió bien la última vez. Luz roja: falló o no ha corrido, y ese trabajo no se está haciendo. Toca un robot para ver qué hace.</p>' + ((O.tareas && O.tareas.lista) || []).map(x => { const tarde = x.siguiente && Date.now() - Date.parse(x.siguiente) > 2 * 3600e3; return `<div class="fila"><span class="luz ${x.resultado !== 'bien' || tarde ? 'rojo' : 'verde'}"></span> ${esc(x.nombre)}${x.para ? `<small>${esc(x.para)}</small>` : ''}<small>De ${esc(x.deQuien)} · última vez ${hace(x.ultimaVez)} (${esc(x.resultado)}) · siguiente ${fechaC(x.siguiente)}${tarde ? ' · no está corriendo' : ''}</small></div>`; }).join('');
  } else if (sel.tipo === 'robot') {
    const x = ((O.tareas && O.tareas.lista) || [])[sel.i] || {}, tarde = x.siguiente && Date.now() - Date.parse(x.siguiente) > 2 * 3600e3;
    t = '🤖 ' + (x.nombre || 'Robot');
    h = `<p class="contexto">${esc(x.para || 'Un trabajo que se hace solo, a su hora, sin que nadie lo active.')}</p><div class="fila"><span class="luz ${x.resultado !== 'bien' || tarde ? 'rojo' : 'verde'}"></span> ${x.resultado === 'bien' && !tarde ? 'Trabajando bien' : tarde ? 'No está corriendo' : 'Algo falló'}<small>Lo pidió ${esc(x.deQuien || '')} · trabaja solo, sin que nadie lo active</small></div>`
      + `<div class="fila">Última vez<small>${hace(x.ultimaVez)} (${esc(x.resultado || '')})</small></div><div class="fila">Siguiente vez<small>${fechaC(x.siguiente)}</small></div>`;
  } else if (sel.tipo === 'gris') {
    const PRUEBAS = '<p class="titulo">Copias y pruebas</p><p class="contexto chico">Las usamos para probar cambios sin tocar a los asistentes de verdad. Nadie de afuera las usa.</p>' + as.filter(a => ['prueba', 'base', 'copia'].includes(a.tipo) && a.id !== 'donde').map(a => filaAsistente(a, true)).join('');
    t = 'Cuarto gris · dijeron que no'; h = '<p class="contexto">Asistentes que hicimos para alguien que dijo que no, o que dejamos de usar. Se guardan aquí, sin borrarlos, por si algún día se retoman o para reusar lo que ya funcionó en otro cliente.</p>' + as.filter(a => a.tipo === 'dijo_no' || a.tipo === 'archivado' || a.id === 'donde').map(a => filaAsistente(a, true)).join('') + PRUEBAS;
  } else if (sel.tipo === 'oracion') {
    t = 'Cuarto de oración'; h = '<p class="contexto">Jesús, el que todo lo hace posible, el que nos apoya en nuestro trabajo.</p>';

  }
  if (sel.tipo !== 'resumen') h = `<button class="fila" id="aResumen" style="color:var(--azul)">‹ Volver</button>` + h;
  $('#infoT').textContent = t; k.innerHTML = h; k.scrollTop = y;
  const ar = $('#aResumen'); if (ar) ar.onclick = () => elegir(sel.tipo === 'estado' ? { tipo: 'cerrado', cuarto: 'cerrado' } : { tipo: 'resumen' });
}

$('#infoC').addEventListener('click', e => {
  { const r = e.target.closest('[data-cuarto]'); if (r) return elegir({ tipo: r.dataset.ver || r.dataset.cuarto, cuarto: r.dataset.cuarto }); }
  const b = e.target.closest('[data-abre],[data-llamada]'); if (!b) return;
  if (b.dataset.llamada) return T.verLlamada(b.dataset.llamada);
  try { T.abrir(JSON.parse(b.dataset.abre)); } catch (x) {}
});

// ---------- Pantalla completa ----------
// El CRM y Crea tu recepcionista SON los del Tablero (con su orden, sus fotos y su botón de editar): se abren encima
// del mapa, en la misma página, y al cerrarlos se vuelve al mapa. Aquí solo vive la Librería.
const TABLERO = { crm: 'crm', crea: 'demo' };
let charla = [];
function abrirHerramienta(cual, tel, desdeHistoria) {
  if (TABLERO[cual]) return T.abrir({ tipo: TABLERO[cual] });
  if (!desdeHistoria) history.pushState({ herramienta: cual }, '');
  $('#herrT').textContent = 'Jason · Librería'; $('#texto').placeholder = 'Pregúntale a Jason lo que sea'; $('#texto').value = '';
  mostrar('herramienta'); pintarLibreria();
}
$('#volver').onclick = () => history.back();
function pintarLibreria() {
  // La respuesta más nueva va arriba, pegada al cuadro de escribir: el teclado nunca la tapa.
  const pares = []; for (let i = 0; i < charla.length; i += 2) pares.push(charla.slice(i, i + 2));
  const k = $('#herrC');
  k.innerHTML = pares.length ? pares.reverse().map(([q, r]) => `<div class="msj yo">${esc(q.texto)}</div><div class="msj">${esc(r ? r.texto : '')}</div>`).join('') : '<p class="contexto">Jason vive en la Librería: sabe todo lo de MOON y, si algo no lo sabe, lo busca en internet. Pregúntale lo que sea con tus palabras; si usa una palabra técnica, te la explica con un ejemplo.</p><p class="fila"><small>Ejemplos: ¿Se puede poner un asistente en Instagram? · ¿Qué diferencia hay entre créditos y tokens? · ¿Podemos hacer un asistente para un dentista?</small></p>';
  k.scrollTop = 0;
}
$('#escribe').onsubmit = async e => {
  e.preventDefault();
  const q = $('#texto').value.trim(); if (!q) return;
  $('#texto').value = '';
  const antes = charla.map(m => ({ yo: !!m.yo, texto: m.texto })).slice(-6);
  charla.push({ yo: true, texto: q }, { texto: 'Jason está investigando…' }); pintarLibreria();
  const j = await oficina('libreria', { pregunta: q, antes });
  charla[charla.length - 1] = { texto: j.ok ? j.respuesta : (j.mensaje || 'No se pudo contestar. Intenta de nuevo.') };
  pintarLibreria();
};


  // Lo que el Tablero le pide a la Oficina
  ver = async function () {
    quiere = true;
    if (!O) { try { O = JSON.parse(localStorage.getItem(COPIA) || 'null'); } catch (e) {} if (O) cargar(); }   // con copia: se dibuja ya y lo nuevo llega solo
    await Promise.all([O ? 0 : cargar(), previo && previo.piel]);   // datos y monitos listos antes del primer dibujo
    if (!quiere) return;   // mientras llegaban, se abrió otra pantalla: el mapa no se pone encima
    const nueva = host.hidden;
    host.hidden = false;   // a partir de aquí todo pasa en el mismo instante: el mapa aparece ya completo
    if (window.Piel && Piel.pausa) Piel.pausa(false);
    if (!O) {   // sin internet: nunca una pantalla vacía; se dice qué pasa y se vuelve a intentar solo
      mostrar('mapa'); $('#infoT').textContent = 'Sin conexión';
      $('#infoC').innerHTML = '<p class="contexto">No se pudo traer cómo va la oficina. Revisa tu internet: se vuelve a intentar solo en unos segundos.</p>';
      setTimeout(() => { if (visible() && !O) ver(); }, 8000); return;
    }
    C = T.D();
    if (nueva || $('#mapa').hidden) { if ($('#herramienta').hidden) mostrar('mapa'); ajustarVista(); }
    dibujarMundo(); pintarInfo(!nueva);
    // Sin fundido: en modo claro un fundido del mapa oscuro se vería como un destello.
    if (!listo) { listo = true; setInterval(() => { if (visible() && document.visibilityState === 'visible') cargar(); }, 60e3); }
  };
  // Para los jueces: las mismas piezas que medían cuando la Oficina era su propia página.
  window.__ofi = { get vista() { return vista; }, MUNDO, zoomEn, dibujarMundo, ajustarVista, abrirHerramienta, raiz };
  esconder = function () { quiere = false; if (!host || host.hidden) return; host.hidden = true; if (window.Piel && Piel.pausa) Piel.pausa('fija'); };
};
let ver = () => {}, esconder = () => {};
return { preparar, montar, ver: a => ver(a), esconder: () => esconder(), visible, buscar: q => raiz && raiz.querySelector(q) };
})();
