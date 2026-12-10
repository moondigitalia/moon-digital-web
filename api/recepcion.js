// RECEPCIONISTA DE MOON (Recepciones a Volumen, 1-dic-2026): las herramientas que usa la recepcionista en la llamada.
//   horarios → los horarios libres del negocio (su horario, sus cierres, sus citas y, si está conectado, su Google Calendar)
//   apartar  → aparta una cita "por confirmar" en un solo paso (si alguien ganó ese horario, regresa otros)
//   recado   → guarda un recado (urgente o no)
// Sirve para cualquier negocio: lo de cada uno (horario, cierres, a quién avisar) vive en SU base, nunca en este código
// (este repositorio es público). Cada cliente tiene su propia base: RECEPCION_BASES = {"<cliente>":"<id de su base>"}.
// Quien llama a esta dirección trae la clave X-Recepcion-Clave (vive en Vercel y en ElevenLabs, nunca aquí).
const crypto = require('crypto');
const G = require('./_google-cal.js');

const ESTADOS_OCUPAN = "('por_confirmar','confirmada')";
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const NUM = ['doce', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce'];

function igual(a, b) {
  if (!a || !b) return false;
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function leer(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  return new Promise((ok) => {
    let s = '';
    req.on('data', (c) => { s += c; if (s.length > 20000) req.destroy(); });
    req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch (e) { ok({}); } });
    req.on('error', () => ok({}));
  });
}
const limpio = (t, max) => String(t == null ? '' : t).replace(/[<>{}]/g, '').replace(/\s+/g, ' ').trim().slice(0, max || 300);

function base(cliente) {
  let mapa = {};
  try { mapa = JSON.parse(process.env.RECEPCION_BASES || '{}'); } catch (e) { mapa = {}; }
  return /^[a-z0-9-]{2,40}$/.test(cliente || '') ? mapa[cliente] : null;
}
// Devuelve el resultado completo (filas y cuántas cambió) de una instrucción en la base del cliente.
async function sql(bd, q, params) {
  const { CF_ACCOUNT_ID, CF_D1_TOKEN } = process.env;
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/d1/database/${bd}/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${CF_D1_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sql: q, params: params || [] }),
    signal: AbortSignal.timeout(12000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.success) throw new Error('base ' + r.status);
  const x = (j.result && j.result[0]) || {};
  return { filas: x.results || [], cambios: (x.meta && x.meta.changes) || 0 };
}

// ---------- tiempo (todo en la hora local del negocio, "AAAA-MM-DDTHH:MM") ----------
function ahoraLocal(zona) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
const aMin = (h) => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
const aHora = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
function sumarDias(fecha, n) { const d = new Date(fecha + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function sumarMin(local, n) { const [f, h] = local.split('T'); const t = aMin(h) + n; return `${sumarDias(f, Math.floor(t / 1440))}T${aHora(((t % 1440) + 1440) % 1440)}`; }
const diaSemana = (fecha) => new Date(fecha + 'T12:00:00Z').getUTCDay();

function horaEnPalabras(h) {
  const [hh, mm] = h.split(':').map(Number);
  const nombre = NUM[hh % 12] + (mm === 30 ? ' y media' : mm === 15 ? ' y cuarto' : mm ? ' ' + mm : '');
  const parte = hh < 12 ? 'de la mañana' : hh < 13 ? 'del mediodía' : hh < 19 ? 'de la tarde' : 'de la noche';
  return `${hh % 12 === 1 ? 'la' : 'las'} ${nombre} ${parte}`;
}
function enPalabras(local) {
  const [f, h] = local.split('T');
  const [, m, d] = f.split('-').map(Number);
  return `${DIAS[diaSemana(f)]} ${d} de ${MESES[m - 1]} a ${horaEnPalabras(h)}`;
}

// ---------- disponibilidad ----------
async function ocupados(bd, cfg, desde, hasta, cliente, prueba) {
  const { filas } = await sql(bd, `SELECT inicio, fin FROM citas WHERE estado IN ${ESTADOS_OCUPAN} AND prueba = ? AND inicio < ? AND fin > ?`, [prueba ? 1 : 0, hasta, desde]);
  const lista = filas.map((f) => [f.inicio, f.fin]);
  // Su Google Calendar (cuando esté conectado): solo libre u ocupado, nunca nombres.
  const cal = process.env['RECEPCION_CAL_' + cliente.toUpperCase().replace(/-/g, '_')];
  if (cal) {
    const r = await fetch(cal + (cal.includes('?') ? '&' : '?') + 'desde=' + encodeURIComponent(desde) + '&hasta=' + encodeURIComponent(hasta), { signal: AbortSignal.timeout(10000), redirect: 'follow' });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || !Array.isArray(j.ocupado)) throw new Error('calendario');
    for (const o of j.ocupado) lista.push([o[0], o[1]]);
  }
  // Su Google Calendar (config 'calendario' en su base): libre u ocupado. Si no responde, falla todo a propósito:
  // la recepcionista no ofrece horarios que quizá ya estén ocupados y toma el recado.
  const gcal = await G.delNegocio(sql, bd);
  if (gcal) for (const o of await G.ocupado(gcal, cfg.zona, desde, hasta)) lista.push(o);
  return lista;
}
// Anota, confirma o quita la cita en su Google Calendar. Si Google falla, la cita sigue bien en su agenda y panel.
async function alCalendario(bd, cfg, cita, estado, prueba) {
  try {
    const gcal = await G.delNegocio(sql, bd);
    if (!gcal || (prueba && !gcal.tambien_pruebas)) return;
    if ((estado === 'por_confirmar' || estado === 'confirmada') && !cita.gcal) {
      const id = await G.anotar(gcal, cfg.zona, cita, estado);
      await sql(bd, 'UPDATE citas SET gcal = ? WHERE id = ?', [id, cita.id]);
    } else if (estado === 'mover' && cita.gcal) {
      await G.mover(gcal, cfg.zona, cita.gcal, cita);
    } else if (cita.gcal) {
      await G.cambiar(gcal, cita.gcal, estado, cita);
      if (estado !== 'confirmada') await sql(bd, 'UPDATE citas SET gcal = NULL WHERE id = ?', [cita.id]);
    }
  } catch (e) { console.error('[recepcion] calendario', e.message); }
}
function huecosDelDia(cfg, fecha, dur, lista, minimo) {
  if ((cfg.cierres || []).some(([a, b]) => fecha >= a && fecha <= b)) return [];
  const ventanas = (cfg.horario || {})[String(diaSemana(fecha) || 7)] || [];
  const salida = [];
  for (const [a, b] of ventanas) {
    for (let t = aMin(a); t + dur <= aMin(b); t += cfg.paso || 30) {
      const ini = `${fecha}T${aHora(t)}`, fin = `${fecha}T${aHora(t + dur)}`;
      if (ini < minimo) continue;
      if (lista.some(([x, y]) => ini < y && fin > x)) continue;
      salida.push(ini);
    }
  }
  return salida;
}
async function disponibles(bd, cfg, cliente, tipo, dia, prueba) {
  const dur = (cfg.duracion || {})[tipo] || 60;
  const ahora = ahoraLocal(cfg.zona);
  const minimo = sumarMin(ahora, (cfg.anticipo_horas || 2) * 60);
  const hoy = ahora.slice(0, 10);
  const ultimo = sumarDias(hoy, Math.max(cfg.dias_adelante || 21, 45));
  const lista = await ocupados(bd, cfg, `${hoy}T00:00`, `${ultimo}T23:59`, cliente, prueba);
  if (dia && /^\d{4}-\d{2}-\d{2}$/.test(dia)) return { dur, dias: [[dia, huecosDelDia(cfg, dia, dur, lista, minimo)]] };
  const dias = [];
  for (let i = 0, f = hoy; f <= ultimo && dias.length < 3; i++, f = sumarDias(hoy, i)) {
    const h = huecosDelDia(cfg, f, dur, lista, minimo);
    if (h.length) dias.push([f, h]);
  }
  return { dur, dias };
}
// Dos o tres opciones repartidas: la primera libre, una de otra parte del día y la del siguiente día con lugar.
function escoger(dias) {
  dias = dias.filter((x) => x[1].length);
  const out = [];
  if (!dias.length) return out;
  const [, h0] = dias[0];
  out.push(h0[0]);
  const otra = h0.find((x) => (x.slice(11) < '14:00') !== (h0[0].slice(11) < '14:00'));
  if (otra) out.push(otra);
  if (dias[1]) out.push(dias[1][1][0]);
  else if (h0.length > 2 && !out.includes(h0[h0.length - 1])) out.push(h0[h0.length - 1]);
  return out.slice(0, 3).map((inicio) => ({ inicio, texto: enPalabras(inicio) }));
}

// ---------- avisos a quien atiende el negocio ----------
async function avisar(bd, cfg, texto, cliente) {
  texto += '\nÁbrelo aquí: ' + require('./recepcion-panel.js').link(cliente);
  const { filas } = await sql(bd, 'INSERT INTO avisos (para, texto) VALUES (?, ?) RETURNING id', [cfg.avisar_a || '', texto]);
  const llave = process.env.RECEPCION_AVISOS_LLAVE;
  if (!llave || !cfg.avisar_a) return; // queda guardado; sale cuando la puerta esté conectada (el panel ya lo muestra)
  try {
    const r = await fetch(process.env.JASON_PUERTA_URL || 'https://jason.moondigitalia.workers.dev/api/puerta', {
      method: 'POST', headers: { Authorization: 'Bearer ' + llave, 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: 'mensaje', telefono: cfg.avisar_a, texto }), signal: AbortSignal.timeout(7000),
    });
    const j = await r.json().catch(() => ({}));
    await sql(bd, 'UPDATE avisos SET estado = ?, intentos = intentos + 1, error = ? WHERE id = ?', [r.ok && j.ok ? 'enviado' : 'pendiente', r.ok && j.ok ? null : limpio(j.error || r.status, 120), filas[0].id]);
  } catch (e) {
    await sql(bd, 'UPDATE avisos SET intentos = intentos + 1, error = ? WHERE id = ?', [limpio(e.message, 120), filas[0].id]).catch(() => {});
  }
}
async function notaParaAsistente(bd, telefono, prueba) {
  const t = String(telefono || '').replace(/\D/g, '').slice(-10);
  if (t.length !== 10) return '';
  const f = await sql(bd, 'SELECT asistente FROM pacientes WHERE telefono = ? AND prueba = ?', [t, prueba]).catch(() => ({ filas: [] }));
  return ((f.filas || [])[0] || {}).asistente || '';
}
const tel10 = (t) => { const d = String(t || '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
const telBonito = (t) => (t ? `${t.slice(0, 3)} ${t.slice(3, 6)} ${t.slice(6)}` : 'sin número');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  G.usar(req);
  if (req.method !== 'POST') { res.status(405).json({ ok: false }); return; }
  // Sin clave en Vercel (todavía en armado) solo se aceptan pruebas: nada cuenta como cita real ni manda avisos.
  const conClave = !!process.env.RECEPCION_CLAVE;
  // Al cambiar la clave, RECEPCION_CLAVE_ANTERIOR la sigue aceptando unos minutos para que nada se caiga; luego se borra.
  const traida = req.headers['x-recepcion-clave'];
  if (conClave && !(igual(traida, process.env.RECEPCION_CLAVE) || igual(traida, process.env.RECEPCION_CLAVE_ANTERIOR))) { res.status(401).json({ ok: false }); return; }
  const d = await leer(req);
  const q = req.query || {};
  const cliente = String(d.cliente || q.c || '');
  const bd = base(cliente);
  if (!bd) { res.status(404).json({ ok: false }); return; }
  if (q.inicio === '1') {
    // Al empezar cada llamada (ElevenLabs pregunta aquí): ¿su asistente está en pausa? Si algo falla, la llamada sigue normal.
    let pausa = false, nombre = '';
    try {
      const f = await Promise.race([sql(bd, "SELECT clave, valor FROM config WHERE clave IN ('negocio','pausa')"), new Promise((_, no) => setTimeout(() => no(new Error('lento')), 2500))]);
      const c = Object.fromEntries(f.filas.map((x) => [x.clave, x.valor]));
      const neg = JSON.parse(c.negocio || '{}');
      nombre = neg.nombre || '';
      pausa = enPausa(c.pausa, 'llamadas', neg.zona);
    } catch (e) { console.error('[recepcion] inicio', cliente, e.message); }
    res.status(200).json(Object.assign({ type: 'conversation_initiation_client_data', dynamic_variables: { pausa: pausa ? 'si' : 'no' } },
      pausa ? { conversation_config_override: { agent: { first_message: `Gracias por llamar${nombre ? ' a ' + nombre : ''}. ¿Con quién tengo el gusto? En seguida le comunico.` } } } : {}));
    return;
  }
  const prueba = !conClave || /^test-/.test(String(d.conversacion || '')) || d.prueba === true ? 1 : 0;
  try {
    const { filas } = await sql(bd, "SELECT valor FROM config WHERE clave = 'negocio'");
    const cfg = JSON.parse(filas[0].valor);
    const tipo = d.tipo === 'seguimiento' ? 'seguimiento' : 'primera_vez';

    if (d.accion === 'horarios') {
      const { dias } = await disponibles(bd, cfg, cliente, tipo, d.dia, prueba);
      const opciones = escoger(dias);
      if (!opciones.length) { res.status(200).json({ ok: true, opciones: [], nota: d.dia ? ((cfg.cierres || []).some(([x, y]) => d.dia >= x && d.dia <= y) ? 'Ese día el negocio está cerrado; ofrece buscar otro día.' : 'Ese día no hay lugar; ofrece buscar otro día.') : 'No hay lugar en las próximas semanas: toma el recado.' }); return; }
      // Lo que el negocio le dejó anotado a su asistente sobre esta persona ("prefiere tardes").
      const nota = await notaParaAsistente(bd, d.telefono_llamada, prueba);
      res.status(200).json(nota ? { ok: true, opciones, nota_del_negocio: nota } : { ok: true, opciones });
      return;
    }

    if (d.accion === 'apartar') {
      const inicio = String(d.inicio || '');
      const nombre = limpio(d.nombre, 80);
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(inicio) || !nombre) { res.status(200).json({ ok: false, error: 'Falta el horario exacto (inicio de ver_horarios) o el nombre.' }); return; }
      const conv = limpio(d.conversacion, 80);
      const telefono = tel10(d.telefono) || tel10(d.telefono_llamada);
      // La misma llamada vuelve a apartar el mismo horario (por ejemplo, para agregar su WhatsApp): se actualiza, no se duplica.
      if (conv) {
        const misma = await sql(bd, `UPDATE citas SET nombre = ?, telefono = COALESCE(NULLIF(?, ''), telefono), whatsapp = ?, motivo = COALESCE(NULLIF(?, ''), motivo), notas = COALESCE(NULLIF(?, ''), notas), cambiado = strftime('%Y-%m-%dT%H:%M:%SZ','now')
          WHERE conversacion = ? AND inicio = ? AND estado = 'por_confirmar'`, [nombre, telefono, d.whatsapp === false ? 0 : 1, limpio(d.motivo, 200), limpio(d.notas, 300), conv, inicio]);
        if (misma.cambios) { res.status(200).json({ ok: true, estado: 'por_confirmar', texto: enPalabras(inicio), nota: 'Es la misma cita; solo se actualizaron sus datos.' }); return; }
      }
      const { dur, dias } = await disponibles(bd, cfg, cliente, tipo, inicio.slice(0, 10), prueba);
      const libres = (dias[0] && dias[0][1]) || [];
      if (!libres.includes(inicio)) {
        const otros = escoger((await disponibles(bd, cfg, cliente, tipo, null, prueba)).dias);
        res.status(200).json({ ok: false, ocupado: true, error: 'Ese horario ya no está libre. Ofrece estas opciones.', opciones: otros });
        return;
      }
      const fin = sumarMin(inicio, dur);
      // Una sola cita por confirmar por persona. Si la misma persona (mismo teléfono y mismo nombre) ya tenía una
      // de otra plática, esto es un CAMBIO de horario: se aparta la nueva y la anterior se libera sola.
      // Si el nombre es otro (otra persona del mismo teléfono, por ejemplo un familiar), es otra cita aparte.
      const base = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().split(/\s+/)[0] || '';
      let anterior = null;
      if (telefono) {
        const ya = await sql(bd, `SELECT id, inicio, nombre, gcal FROM citas WHERE telefono = ? AND estado = 'por_confirmar' AND prueba = ? AND COALESCE(conversacion,'') <> ? AND inicio >= ?`, [telefono, prueba, conv, ahoraLocal(cfg.zona)]);
        anterior = ya.filas.find((f) => base(f.nombre) === base(nombre)) || null;
      }
      const r = await sql(bd, `INSERT INTO citas (inicio, fin, tipo, nombre, telefono, whatsapp, motivo, notas, conversacion, prueba)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM citas WHERE estado IN ${ESTADOS_OCUPAN} AND prueba = ? AND inicio < ? AND fin > ?)`,
        [inicio, fin, tipo, nombre, telefono, d.whatsapp === false ? 0 : 1, limpio(d.motivo, 200), limpio(d.notas, 300), conv, prueba, prueba, fin, inicio]);
      if (r.cambios && conv) {
        // En la misma llamada solo vale la última: si ya había apartado otra, esa se libera.
        const viejas = (await sql(bd, `SELECT id, gcal, nombre, motivo FROM citas WHERE conversacion = ? AND estado = 'por_confirmar' AND inicio <> ?`, [conv, inicio])).filas;
        await sql(bd, `UPDATE citas SET estado = 'reemplazada', cambiado = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE conversacion = ? AND estado = 'por_confirmar' AND inicio <> ?`, [conv, inicio]);
        for (const v of viejas) await alCalendario(bd, cfg, v, 'reemplazada', prueba);
      }
      if (r.cambios) {
        const nueva = (await sql(bd, `SELECT id FROM citas WHERE inicio = ? AND prueba = ? AND estado = 'por_confirmar' ORDER BY id DESC LIMIT 1`, [inicio, prueba])).filas[0];
        if (nueva) await alCalendario(bd, cfg, { id: nueva.id, inicio, fin, nombre, motivo: limpio(d.motivo, 120), notas: limpio(d.notas, 300), telefono: telBonito(telefono) }, 'por_confirmar', prueba);
      }
      if (!r.cambios) {
        const otros = escoger((await disponibles(bd, cfg, cliente, tipo, null, prueba)).dias);
        res.status(200).json({ ok: false, ocupado: true, error: 'Alguien acaba de tomar ese horario. Ofrece estas opciones.', opciones: otros });
        return;
      }
      if (anterior && anterior.inicio !== inicio) {
        await sql(bd, `UPDATE citas SET estado = 'reemplazada', cambiado = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?`, [anterior.id]);
        await alCalendario(bd, cfg, anterior, 'reemplazada', prueba);
        res.status(200).json({ ok: true, estado: 'por_confirmar', texto: enPalabras(inicio), cambio_de: enPalabras(anterior.inicio), nota: `Se cambió su cita: la de ${enPalabras(anterior.inicio)} quedó libre y ahora es ${enPalabras(inicio)}, por confirmar. Díselo así.` });
        return;
      }
      if (!prueba) await avisar(bd, cfg, `Nueva cita por confirmar: ${nombre}, ${enPalabras(inicio)}. Motivo: ${limpio(d.motivo, 120) || 'sin motivo'}. Tel. ${telBonito(telefono)}.`, cliente);
      res.status(200).json({ ok: true, estado: 'por_confirmar', texto: enPalabras(inicio) });
      return;
    }

    if (d.accion === 'recado') {
      const recado = limpio(d.recado, 500);
      if (!recado) { res.status(200).json({ ok: false, error: 'Falta qué necesita.' }); return; }
      const nombre = limpio(d.nombre, 80);
      const telefono = tel10(d.telefono) || tel10(d.telefono_llamada);
      const urgente = d.urgente === true ? 1 : 0;
      await sql(bd, 'INSERT INTO recados (nombre, telefono, recado, urgente, conversacion, prueba) VALUES (?, ?, ?, ?, ?, ?)',
        [nombre, telefono, recado, urgente, limpio(d.conversacion, 80), prueba]);
      if (!prueba) await avisar(bd, cfg, `${urgente ? 'URGENTE · ' : ''}Recado de ${nombre || 'alguien que no dio su nombre'} (tel. ${telBonito(telefono)}): ${recado}`, cliente);
      res.status(200).json({ ok: true });
      return;
    }
    res.status(400).json({ ok: false, error: 'accion: horarios, apartar o recado' });
  } catch (e) {
    console.error('[recepcion]', cliente, e.message);
    // La recepcionista, si algo falla, no ofrece horarios: toma el recado (regla R4).
    res.status(200).json({ ok: false, error: 'La agenda no respondió: no ofrezcas horarios; toma el recado.' });
  }
};
// Para las pruebas locales (sin base): las piezas puras.
module.exports._piezas = { enPalabras, huecosDelDia, escoger, sumarMin };
module.exports.notaParaAsistente = notaParaAsistente;
// Pausa que ella pone desde su panel: config 'pausa' = { llamadas, whatsapp }, cada uno '' (activo), 'siempre' o la hora local en que termina.
function enPausa(valor, canal, zona) {
  let p = {}; try { p = typeof valor === 'string' ? JSON.parse(valor || '{}') : (valor || {}); } catch (e) { p = {}; }
  const v = p[canal] || '';
  if (!v) return false;
  if (v === 'siempre') return true;
  return v > new Intl.DateTimeFormat('sv-SE', { timeZone: zona || 'America/Mexico_City', dateStyle: 'short', timeStyle: 'short' }).format(new Date()).replace(' ', 'T');
}
module.exports.enPausa = enPausa;
module.exports.alCalendario = alCalendario;
module.exports.ocupados = ocupados;
module.exports.ESTADOS_OCUPAN = ESTADOS_OCUPAN;
