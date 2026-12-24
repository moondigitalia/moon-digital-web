// RECEPCIONISTA DE MOON POR WHATSAPP (Recepciones a Volumen, 1-dic-2026).
// El WhatsApp Business del negocio sigue en su celular ("coexistencia"); un enchufe (Dualhook) hace que WhatsApp
// mande aquí cada mensaje. La recepcionista contesta con LAS MISMAS instrucciones y LA MISMA agenda que en el teléfono.
//
// Dirección que se le da al enchufe:  https://moondigitalia.com/api/whatsapp-recepcion?c=<cliente>&k=<token>
//   <token> = firma(CF_D1_TOKEN, cliente): nadie más puede escribir aquí. Sirve también como "verify token".
// Lo de cada cliente vive en SU base (este repositorio es público):
//   config 'whatsapp'      → { numero_id, llave, modo: 'prueba'|'real', solo_a: [10 dígitos], no_contesta: [10 dígitos],
//                              minutos_persona: 5, api: 'https://api.dualhook.com/v25.0' }
//   instrucciones → se leen de la recepcionista de voz en ElevenLabs (agente_id en config 'whatsapp'), así nunca se
//                   desfasan de la llamada; si no se pueden leer, se usa config 'instrucciones' (copia de respaldo).
// ?ensayo=1 (con el mismo token): contesta en la respuesta y no envía nada; cuenta como prueba.
// Reglas: en modo prueba solo contesta a los números de solo_a y todo queda como prueba (sin avisos);
// nunca contesta a no_contesta; si alguien del negocio escribió en ese chat hace menos de minutos_persona (5), se calla; después retoma.
const crypto = require('crypto');
const recepcion = require('./recepcion.js');

const MODELOS = ['claude-haiku-5-5', 'claude-haiku-4-5'];
const MAX_VUELTAS = 4;

function token(cliente) {
  return crypto.createHmac('sha256', String(process.env.CF_D1_TOKEN || '') + ':whatsapp-recepcion').update(cliente).digest('hex').slice(0, 32);
}
function igual(a, b) {
  if (!a || !b) return false;
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function base(cliente) {
  let mapa = {};
  try { mapa = JSON.parse(process.env.RECEPCION_BASES || '{}'); } catch (e) { mapa = {}; }
  return /^[a-z0-9-]{2,40}$/.test(cliente || '') ? mapa[cliente] : null;
}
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
function leer(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  return new Promise((ok) => {
    let s = '';
    req.on('data', (c) => { s += c; if (s.length > 200000) req.destroy(); });
    req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch (e) { ok({}); } });
    req.on('error', () => ok({}));
  });
}
function leerForm(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  return new Promise((ok) => {
    let s = '';
    req.on('data', (c) => { s += c; if (s.length > 5000) req.destroy(); });
    req.on('end', () => ok(Object.fromEntries(new URLSearchParams(s))));
    req.on('error', () => ok({}));
  });
}
const pagina = (cuerpo) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Conectar WhatsApp · MOON</title>
<style>body{font-family:system-ui,sans-serif;max-width:30rem;margin:0 auto;padding:1.5rem;font-size:17px;color:#111;background:#f6f3ee;line-height:1.45}h1{font-size:1.4rem}label{display:block;margin:1rem 0;font-weight:600}input{display:block;width:100%;box-sizing:border-box;margin-top:.35rem;padding:.8rem;font-size:16px;border:1px solid #bbb;border-radius:999px}button{margin-top:.5rem;padding:.85rem 1.6rem;font-size:16px;font-weight:700;border:0;border-radius:999px;background:#1d3fbf;color:#fff}</style></head><body>${cuerpo}</body></html>`;
const tel10 = (t) => { const d = String(t || '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
const ahoraIso = () => new Date().toISOString();

// ---------- lo que llega de WhatsApp (formato oficial de Meta) ----------
function eventos(cuerpo) {
  const fuera = [];
  for (const e of cuerpo.entry || []) for (const c of e.changes || []) {
    const v = c.value || {};
    if (c.field === 'messages') {
      for (const m of v.messages || []) {
        const texto = m.type === 'text' ? m.text && m.text.body
          : m.type === 'button' ? m.button && m.button.text
          : m.type === 'interactive' ? (m.interactive && ((m.interactive.button_reply || {}).title || (m.interactive.list_reply || {}).title)) : '';
        fuera.push({ tipo: 'paciente', id: m.id, de: tel10(m.from), texto: texto || '', clase: m.type, media: (m.type === 'audio' && m.audio && m.audio.id) || '', nombre: ((v.contacts || [])[0] || {}).profile ? v.contacts[0].profile.name : '' });
      }
    }
    if (c.field === 'smb_message_echoes') {
      for (const m of v.message_echoes || v.messages || []) fuera.push({ tipo: 'negocio', id: m.id, de: tel10(m.to), texto: (m.text && m.text.body) || '', clase: m.type || 'sin_tipo' });
    }
  }
  return fuera;
}

// ---------- las herramientas: las mismas de la llamada, contra la misma agenda ----------
const HERRAMIENTAS = [
  { name: 'ver_horarios', description: 'Consulta los horarios libres en la agenda real. Úsala SIEMPRE antes de ofrecer un día u hora, sin anunciarlo. Ofrece solo 2 o 3 de las opciones.',
    input_schema: { type: 'object', properties: { tipo: { type: 'string', enum: ['primera_vez', 'seguimiento'] }, dia: { type: 'string', description: 'Solo si pidió un día concreto: AAAA-MM-DD.' } }, required: ['tipo'] } },
  { name: 'apartar_cita', description: "Aparta la cita (queda 'por confirmar'). UNA sola vez, cuando ya tienes horario elegido, nombre y motivo. Si responde ocupado, ofrece las opciones que regresa. Si la persona quiere CAMBIAR la hora de una cita que ya apartó, usa esta misma herramienta con la hora nueva: la anterior se libera sola (responde cambio_de).",
    input_schema: { type: 'object', properties: { inicio: { type: 'string', description: "El campo 'inicio' EXACTO que regresó ver_horarios." }, tipo: { type: 'string', enum: ['primera_vez', 'seguimiento'] }, nombre: { type: 'string' }, motivo: { type: 'string' }, notas: { type: 'string' } }, required: ['inicio', 'tipo', 'nombre', 'motivo'] } },
  { name: 'tomar_recado', description: 'Guarda un recado para el negocio. Cuando no quiere cita, pide cancelar, pregunta algo que no está en tu información, hay una urgencia o falla la agenda. Pregunta su nombre antes si no lo tienes.',
    input_schema: { type: 'object', properties: { nombre: { type: 'string' }, recado: { type: 'string' }, urgente: { type: 'boolean' } }, required: ['nombre', 'recado', 'urgente'] } },
];
const ACCION = { ver_horarios: 'horarios', apartar_cita: 'apartar', tomar_recado: 'recado' };

// Llama a la misma función que usa la llamada, por dentro (sin salir a internet).
function usarAgenda(cuerpo) {
  return new Promise((ok) => {
    const req = { method: 'POST', headers: { 'x-recepcion-clave': process.env.RECEPCION_CLAVE || '' }, body: cuerpo };
    const res = { _s: 200, setHeader() {}, status(s) { this._s = s; return this; }, json(j) { ok(j); } };
    Promise.resolve(recepcion(req, res)).catch(() => ok({ ok: false, error: 'La agenda no respondió: toma el recado.' }));
  });
}

async function pensar(sistema, mensajes, herramienta) {
  const llave = process.env.ANTHROPIC_LLAVE;
  for (const modelo of MODELOS) {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'x-api-key': llave, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: modelo, max_tokens: 2000, system: sistema, tools: HERRAMIENTAS, messages: mensajes }),
      signal: AbortSignal.timeout(25000),
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 404 || (r.status === 400 && /model/i.test((j.error || {}).message || ''))) continue;
    if (!r.ok) throw new Error('modelo ' + r.status);
    herramienta.gasto.push({ modelo, fin: j.stop_reason, ...(j.usage || {}) });
    return j;
  }
  throw new Error('sin modelo');
}

// Una vuelta de la recepcionista: lee la plática y regresa lo que hay que contestar.
async function contestar({ instrucciones, cfg, cliente, telefono, nombrePerfil, historial, prueba, fechaTexto, avisoSistema, notaPaciente }) {
  const sistema = [
    { type: 'text', text: instrucciones, cache_control: { type: 'ephemeral' } },
    { type: 'text', text: `\n\n## ESTA PLÁTICA\nEstás en el chat escrito de WhatsApp del negocio, no en llamada. Hoy es ${fechaTexto}. El número de la persona es ${telefono} (ya lo tienes y sí tiene WhatsApp: no se lo pidas ni preguntes "¿le escribo a este mismo número?").${nombrePerfil ? ` En su perfil aparece como "${nombrePerfil}" (confirma su nombre antes de apartar).` : ''} El aviso de privacidad ya se le mandó en el primer mensaje: no se lo vuelvas a preguntar si ya contestó. Aquí no hay llamada: no existe pasar la llamada ni colgar; en una urgencia toma el recado urgente y dile que la doctora le escribe o le llama en cuanto vea el aviso. Escribe como en WhatsApp: corto, sin asteriscos ni listas.${cfg.mapa ? ` Si pide la ubicación o cómo llegar, da la dirección y este link de Google Maps tal cual: ${cfg.mapa}` : ''} Si un mensaje empieza con [Nota de voz], la persona habló y aquí va lo que dijo: contéstalo normal; si algo no se entiende, pregunta solo eso. Las notas entre corchetes en tus mensajes anteriores las pone el sistema con lo que de verdad hiciste: créelas y nunca las escribas tú. Si antes contestaba una persona del negocio y ahora te toca a ti, retoma con naturalidad ("Disculpe la espera, le ayudo yo"), sin volver a presentarte si ya te presentaste antes y sigue desde lo que ya se platicó, sin contradecir a esa persona.${notaPaciente ? ` El negocio te dejó esta nota sobre esta persona; tómala en cuenta sin mencionarla: "${String(notaPaciente).replace(/"/g, "'")}".` : ''}` },
  ];
  const mensajes = historial.map((m) => {
    let hechos = [];
    try { hechos = (JSON.parse(m.detalle || '{}').acciones || []).filter((a) => a.hecho).map((a) => a.hecho); } catch (e) {}
    const nota = hechos.length ? `[Ya hecho en el sistema en este mensaje: ${hechos.join('; ')}. Si apartas otra hora, la anterior se reemplaza sola.]\n` : '';
    return { role: m.quien === 'paciente' ? 'user' : 'assistant', content: (m.quien === 'negocio' ? '[Esto lo escribió una persona del negocio, no tú. Esa persona ya dejó de contestar y ahora atiendes tú: no digas que ella le va a contestar]\n' : '') + nota + m.texto };
  });
  // Dos mensajes seguidos del mismo lado se juntan (el modelo pide turnos alternados).
  const juntos = [];
  for (const m of mensajes) { const u = juntos[juntos.length - 1]; if (u && u.role === m.role) u.content += '\n' + m.content; else juntos.push({ ...m }); }
  while (juntos.length && juntos[0].role !== 'user') juntos.shift();
  if (avisoSistema) { const u = juntos[juntos.length - 1]; if (u && u.role === 'user') u.content += '\n' + avisoSistema; else juntos.push({ role: 'user', content: avisoSistema }); }
  const registro = { gasto: [], acciones: [] };
  const conversacion = `wa-${telefono}-${new Date().toISOString().slice(0, 10)}`;
  for (let i = 0; i < MAX_VUELTAS; i++) {
    const r = await pensar(sistema, juntos, registro);
    const usos = (r.content || []).filter((b) => b.type === 'tool_use');
    if (!usos.length) {
      const texto = (r.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
      return { texto, registro };
    }
    juntos.push({ role: 'assistant', content: r.content });
    const resultados = [];
    for (const u of usos) {
      const x = u.input || {};
      const cuerpo = { accion: ACCION[u.name], cliente, conversacion, prueba, tipo: x.tipo, dia: x.dia, inicio: x.inicio, nombre: x.nombre, motivo: x.motivo, notas: x.notas, recado: x.recado, urgente: x.urgente === true, telefono_llamada: telefono, whatsapp: true };
      const salida = ACCION[u.name] ? await usarAgenda(cuerpo) : { ok: false, error: 'herramienta desconocida' };
      registro.acciones.push({ herramienta: u.name, ok: !!salida.ok,
        ...(u.name === 'apartar_cita' && salida.ok ? { hecho: `cita apartada (por confirmar) para ${x.inicio} a nombre de ${x.nombre}` } : {}),
        ...(u.name === 'tomar_recado' && salida.ok ? { hecho: `recado guardado${x.urgente ? ' como urgente' : ''}` } : {}) });
      resultados.push({ type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(salida) });
    }
    juntos.push({ role: 'user', content: resultados });
  }
  return { texto: '', registro };
}

// Las instrucciones vivas de la recepcionista de voz (una sola fuente para llamada y WhatsApp).
async function instruccionesVivas(cfg, respaldo) {
  const llave = process.env.ELEVENLABS_LECTURA;
  if (cfg.agente_id && llave) {
    try {
      const r = await fetch(`https://api.elevenlabs.io/v1/convai/agents/${encodeURIComponent(cfg.agente_id)}`, { headers: { 'xi-api-key': llave }, signal: AbortSignal.timeout(6000) });
      const j = await r.json().catch(() => ({}));
      const t = (((j.conversation_config || {}).agent || {}).prompt || {}).prompt;
      if (r.ok && t && t.length > 500) return { texto: t, fuente: 'elevenlabs' };
    } catch (e) { /* se usa el respaldo */ }
  }
  return { texto: respaldo || '', fuente: 'respaldo' };
}

async function enviar(cfg, telefono, texto) {
  const r = await fetch(`${cfg.api || 'https://api.dualhook.com/v25.0'}/${cfg.numero_id}/messages`, {
    method: 'POST', headers: { Authorization: 'Bearer ' + cfg.llave, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: '52' + telefono, type: 'text', text: { preview_url: false, body: texto } }),
    signal: AbortSignal.timeout(12000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('envío ' + r.status + ' ' + ((j.error || {}).message || ''));
  return ((j.messages || [])[0] || {}).id || '';
}

// Seguimiento: si Sofía dejó una pregunta y el paciente no contesta en N minutos, le escribe UNA vez.
// Un solo aviso programado por mensaje de Sofía (QStash, plan gratis sin tarjeta); nada revisa todo el tiempo.
async function programarSeguimiento(cfg, cliente, telefono, idSofia) {
  const llaveAviso = process.env.QSTASH_TOKEN || cfg.qstash;   // una sola llave de MOON para todos los clientes
  if (!llaveAviso || cfg.seguimiento === false) return 'sin aviso';
  const minutos = cfg.seguimiento_minutos || 15;
  const destino = `https://moondigitalia.com/api/whatsapp-recepcion?c=${cliente}&k=${token(cliente)}&seguimiento=1`;
  const r = await fetch('https://qstash-us-east-1.upstash.io/v2/publish/' + destino, {
    method: 'POST', headers: { Authorization: 'Bearer ' + llaveAviso, 'Content-Type': 'application/json', 'Upstash-Delay': minutos + 'm', 'Upstash-Retries': '1' },
    body: JSON.stringify({ telefono, id: idSofia }), signal: AbortSignal.timeout(8000),
  }).catch((e) => ({ ok: false, status: 0, text: async () => String(e.message) }));
  if (r.ok) return 'aviso en ' + minutos + ' min';
  const detalle = (await r.text().catch(() => '')).slice(0, 200);
  console.error('[whatsapp-recepcion aviso]', cliente, r.status, detalle);
  return 'aviso falló ' + r.status + ' ' + detalle;
}

// Notas de voz: se baja el audio por Dualhook y ElevenLabs lo pasa a texto (Scribe, ~0.20 USD por hora de audio).
// Si algo falla, regresa '' y Sofía pide que lo escriba, como antes.
async function escucharAudio(cfg, mediaId) {
  const llave = process.env.ELEVENLABS_STT || process.env.ELEVENLABS_LECTURA;
  if (!mediaId || !llave || !cfg.llave) return { texto: '', motivo: 'sin llave o sin audio' };
  try {
    const a = await fetch(`${cfg.api || 'https://api.dualhook.com/v25.0'}/${mediaId}/content`, { headers: { Authorization: 'Bearer ' + cfg.llave }, signal: AbortSignal.timeout(15000) });
    if (!a.ok) return { texto: '', motivo: 'bajar ' + a.status };
    const datos = await a.arrayBuffer();
    if (datos.byteLength > 20 * 1024 * 1024) return { texto: '', motivo: 'muy grande' };
    const forma = new FormData();
    forma.append('model_id', 'scribe_v2');
    forma.append('file', new Blob([datos], { type: a.headers.get('content-type') || 'audio/ogg' }), 'nota.ogg');
    const r = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': llave }, body: forma, signal: AbortSignal.timeout(25000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { texto: '', motivo: 'escuchar ' + r.status + ' ' + JSON.stringify(j.detail || j).slice(0, 120) };
    return { texto: String(j.text || '').trim().slice(0, 2000), segundos: Math.round((j.words || []).slice(-1).map((w) => w.end)[0] || 0) };
  } catch (e) { return { texto: '', motivo: e.message }; }
}

const TABLA = `CREATE TABLE IF NOT EXISTS mensajes (id INTEGER PRIMARY KEY AUTOINCREMENT, wamid TEXT UNIQUE, telefono TEXT,
  quien TEXT, texto TEXT, prueba INTEGER DEFAULT 0, creado TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')), detalle TEXT)`;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  require('./_google-cal.js').usar(req);
  const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  // Dirección corta para escribirla a mano (Kid, 11-dic-2026): moondigitalia.com/wa/<cliente>.<palabras>.<número>
  // La clave corta vive en la base del cliente (config 'conexion'.clave_corta), nunca en este repositorio público.
  // Si coincide, se traduce a la clave larga y todo lo demás sigue igual.
  if (q.corta) {
    const cli = String(q.corta).split('.')[0];
    const bdc = base(cli);
    const con = bdc ? JSON.parse(((await sql(bdc, "SELECT valor FROM config WHERE clave = 'conexion'").catch(() => []))[0] || {}).valor || '{}') : {};
    if (con.clave_corta && igual(String(q.corta).toLowerCase(), con.clave_corta)) {
      q.c = cli; q.k = token(cli);
      if (q['hub.verify_token'] !== undefined && igual(String(q['hub.verify_token']).toLowerCase(), con.clave_corta)) q['hub.verify_token'] = token(cli);
    }
  }
  const cliente = String(q.c || '');
  const bd = base(cliente);
  // Entra quien trae el token de la dirección (WhatsApp) o el candado de la agenda (MOON, para ensayos y preparar).
  const conCandado = !!process.env.RECEPCION_CLAVE && igual(req.headers['x-recepcion-clave'], process.env.RECEPCION_CLAVE);
  if (!bd || !(igual(q.k, token(cliente)) || conCandado)) { res.status(401).json({ ok: false }); return; }
  if (conCandado && q.preparar === '1') {   // la dirección completa que se le da al enchufe
    res.status(200).json({ ok: true, url: `https://moondigitalia.com/api/whatsapp-recepcion?c=${cliente}&k=${token(cliente)}`, calendario: `https://moondigitalia.com/api/calendario-conectar?c=${cliente}&k=${require('./calendario-conectar.js').firma(cliente)}`, guia: `https://moondigitalia.com/api/conexion-dia?c=${cliente}&k=${require('./conexion-dia.js').firma(cliente)}` });
    return;
  }
  if (conCandado && q.probar_calendario === '1') {   // ¿Google le presta la dirección agenda@ al servidor? (sin tocar ningún calendario)
    const G = require('./_google-cal.js');
    try { await G.ficha({ modo: 'compartido' }); res.status(200).json({ ok: true, detalle: 'Google sí le presta la dirección ' + G.DIRECCION }); }
    catch (e) { res.status(200).json({ ok: false, detalle: e.message, con_credencial: !!req.headers['x-vercel-oidc-token'] }); }
    return;
  }
  if (conCandado && q.probar_voz === '1') {
    const llave = process.env.ELEVENLABS_STT || process.env.ELEVENLABS_LECTURA;
    const wav = Buffer.alloc(44 + 16000 * 2); wav.write('RIFF', 0); wav.writeUInt32LE(36 + 32000, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(32000, 40);
    const forma = new FormData(); forma.append('model_id', 'scribe_v2'); forma.append('file', new Blob([wav], { type: 'audio/wav' }), 'silencio.wav');
    const r = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': llave || '' }, body: forma }).catch((e) => ({ status: 0, json: async () => ({ e: e.message }) }));
    const j = await r.json().catch(() => ({}));
    res.status(200).json({ ok: r.status === 200, status: r.status, detalle: r.status === 200 ? 'la llave sirve' : JSON.stringify(j.detail || j).slice(0, 200) });
    return;
  }
  if (conCandado && q.probar_aviso === '1') {
    const hecho = await programarSeguimiento({ seguimiento_minutos: 1 }, cliente, '0000000000', 0);
    res.status(200).json({ ok: true, hecho });
    return;
  }
  if (conCandado && !igual(q.k, token(cliente)) && q.ensayo !== '1') { res.status(401).json({ ok: false }); return; }

  // Página para conectar: quien conecta pega aquí lo que le dio el enchufe (nunca en un chat).
  if (q.conectar === '1' && igual(q.k, token(cliente))) {
    if (req.method === 'POST') {
      const d = await leerForm(req);
      const filas = await sql(bd, "SELECT valor FROM config WHERE clave = 'whatsapp'");
      const cfg = JSON.parse((filas[0] || {}).valor || '{}');
      if (d.numero_id) cfg.numero_id = String(d.numero_id).replace(/\D/g, '').slice(0, 30);
      if (d.llave) cfg.llave = String(d.llave).trim().slice(0, 300);
      if (d.qstash) cfg.qstash = String(d.qstash).trim().slice(0, 400);
      if (d.solo_a) cfg.solo_a = String(d.solo_a).split(/[,\s]+/).map(tel10).filter(Boolean);
      await sql(bd, "INSERT INTO config (clave, valor) VALUES ('whatsapp', ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor", [JSON.stringify(cfg)]);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.status(200).send(pagina(`<h1>Guardado</h1><p>Número de WhatsApp: ${cfg.numero_id ? 'listo' : 'falta'}<br>Llave del enchufe: ${cfg.llave ? 'lista' : 'falta'}<br>Sofía le contesta solo a: ${(cfg.solo_a || []).join(', ') || 'nadie todavía'}<br>Seguimiento a los 15 minutos: ${(process.env.QSTASH_TOKEN || cfg.qstash) ? 'listo' : 'falta'}</p><p>Ya puedes cerrar esta página.</p>`));
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(200).send(pagina(`<h1>Conectar WhatsApp</h1><p>Pega aquí lo que te dio Dualhook. Se guarda directo; no lo mandes por ningún chat.</p>
<form method="post"><label>Phone number ID<input name="numero_id" inputmode="numeric" autocomplete="off"></label>
<label>Llave (empieza con dh_live_)<input name="llave" autocomplete="off"></label>
<label>Tu número personal para la prueba (10 dígitos)<input name="solo_a" inputmode="numeric" autocomplete="off"></label>
<button>Guardar</button></form>`));
    return;
  }
  // Verificación de WhatsApp al conectar la dirección.
  if (req.method === 'GET') {
    if (q['hub.mode'] === 'subscribe' && igual(q['hub.verify_token'], token(cliente))) { res.status(200).send(String(q['hub.challenge'] || '')); return; }
    res.status(200).json({ ok: true, listo: true });
    return;
  }
  if (req.method !== 'POST') { res.status(405).json({ ok: false }); return; }

  const cuerpo = await leer(req);

  // Llega el aviso programado: ¿el paciente sigue sin contestar al mensaje de Sofía?
  if (q.seguimiento === '1') {
    try {
      const tel = tel10(cuerpo.telefono), id = Number(cuerpo.id) || 0;
      const filas = await sql(bd, "SELECT clave, valor FROM config WHERE clave IN ('whatsapp','instrucciones','negocio','pausa')");
      const conf = Object.fromEntries(filas.map((f) => [f.clave, f.valor]));
      const cfg = JSON.parse(conf.whatsapp || '{}');
      const negocio = JSON.parse(conf.negocio || '{}');
      const ultimo = (await sql(bd, "SELECT id, quien, detalle FROM mensajes WHERE telefono = ? AND quien NOT IN ('negocio-auto','negocio-aviso') ORDER BY id DESC LIMIT 1", [tel]))[0];
      // Solo si lo último del chat sigue siendo ESE mensaje de Sofía (nadie contestó, nadie del negocio escribió)
      // y ese mensaje no era ya un seguimiento: máximo un recordatorio, nunca una cadena.
      let yaEra = false; try { yaEra = !!JSON.parse((ultimo || {}).detalle || '{}').seguimiento; } catch (e) {}
      if (!tel || !ultimo || ultimo.id !== id || ultimo.quien !== 'sofia' || yaEra || cfg.seguimiento === false || recepcion.enPausa(conf.pausa, 'whatsapp', negocio.zona)) { res.status(200).json({ ok: true, hecho: 'nada que hacer' }); return; }
      const prueba = cfg.modo !== 'real';
      const historial = (await sql(bd, "SELECT quien, texto, detalle, creado FROM mensajes WHERE telefono = ? AND quien IN ('paciente','sofia','negocio') AND creado > strftime('%Y-%m-%dT%H:%M:%SZ','now','-23 hours') ORDER BY id DESC LIMIT 30", [tel])).reverse();
      const viva = await instruccionesVivas(cfg, conf.instrucciones);
      if (!viva.texto) throw new Error('sin instrucciones');
      const r = await contestar({ instrucciones: viva.texto.replace(/\{\{pausa\}\}/g, 'no').replace(/\{\{system__caller_id\}\}/g, tel), cfg, cliente, telefono: tel, nombrePerfil: '', historial, prueba, notaPaciente: await recepcion.notaParaAsistente(bd, tel, prueba ? 1 : 0),
        fechaTexto: recepcion._piezas.enPalabras(new Intl.DateTimeFormat('sv-SE', { timeZone: negocio.zona || 'America/Mexico_City', dateStyle: 'short', timeStyle: 'short' }).format(new Date()).replace(' ', 'T')),
        avisoSistema: '[Aviso del sistema, no lo escribió el paciente: el paciente no ha contestado tu último mensaje. Escríbele UN solo mensaje corto y amable para retomar, por ejemplo "No tuve respuesta suya, ¿le sirve alguno de los horarios que le compartí?". Recuérdale en pocas palabras lo último que le ofreciste. No uses herramientas, no te presentes otra vez y no repitas todo. PERO si la plática ya quedó cerrada (ya se apartó la cita, el paciente se despidió o dio las gracias, o tu último mensaje solo era un "¿algo más?" de cortesía), no escribas nada: contesta solamente la palabra NADA.]' });
      if (!r.texto || /^\W*nada\W*$/i.test(r.texto.trim())) { res.status(200).json({ ok: true, hecho: 'plática cerrada: sin recordatorio' }); return; }
      const ensayoS = q.ensayo === '1';   // ensayo: escribe el recordatorio pero no lo manda
      const wamid = ensayoS ? 'ensayo-' + ahoraIso() + Math.random() : await enviar(cfg, tel, r.texto);
      await sql(bd, 'INSERT INTO mensajes (wamid, telefono, quien, texto, prueba, detalle) VALUES (?, ?, ?, ?, ?, ?)', [wamid || 'sofia-' + ahoraIso() + Math.random(), tel, 'sofia', r.texto, prueba ? 1 : 0, JSON.stringify({ ...r.registro, seguimiento: true })]);
      res.status(200).json(ensayoS ? { ok: true, hecho: 'recordatorio', texto: r.texto } : { ok: true, hecho: 'recordatorio enviado' });
    } catch (e) {
      console.error('[whatsapp-recepcion seguimiento]', cliente, e.message);
      res.status(200).json({ ok: false });   // 200: que el aviso no se repita
    }
    return;
  }

  const lista = eventos(cuerpo);
  if (!lista.length) { res.status(200).json({ ok: true }); return; }   // estados (entregado, leído) y demás: nada que hacer
  try {
    await sql(bd, TABLA);
    const filas = await sql(bd, "SELECT clave, valor FROM config WHERE clave IN ('whatsapp','instrucciones','negocio','pausa')");
    const conf = Object.fromEntries(filas.map((f) => [f.clave, f.valor]));
    const cfg = JSON.parse(conf.whatsapp || '{}');
    const negocio = JSON.parse(conf.negocio || '{}');
    const ensayo = q.ensayo === '1';   // contesta aquí mismo y no manda nada por WhatsApp (para probar el cerebro)
    const prueba = ensayo || cfg.modo !== 'real';
    const textos = [];
    const hechos = [];

    for (const ev of lista) {
      // Lo que escribe alguien del negocio desde su app: se guarda y Sofía se calla en ese chat.
      if (ev.tipo === 'negocio') {
        // Solo cuenta como "lo atiende una persona" lo que de verdad escribió o mandó alguien
        // (texto, foto, audio, documento…). Reacciones, ediciones y avisos del sistema no callan a Sofía.
        const real = ev.texto || ['image', 'audio', 'video', 'document', 'sticker', 'location', 'contacts', 'voice'].includes(ev.clase);
        // Los mensajes automáticos de la app (ausencia, bienvenida, catálogo) no son una persona contestando:
        // llegan a segundos del mensaje del paciente o repiten un texto que la app ya mandó antes.
        let quien = real ? 'negocio' : 'negocio-aviso';
        if (real && ev.texto) {
          const rapido = await sql(bd, "SELECT 1 FROM mensajes WHERE telefono = ? AND quien = 'paciente' AND creado > strftime('%Y-%m-%dT%H:%M:%SZ','now','-20 seconds') LIMIT 1", [ev.de]);
          const repetido = ev.texto.length >= 40 ? await sql(bd, "SELECT 1 FROM mensajes WHERE quien IN ('negocio','negocio-auto') AND texto = ? AND (wamid IS NULL OR wamid <> ?) LIMIT 1", [ev.texto, ev.id || '']) : [];
          if (rapido.length || repetido.length) quien = 'negocio-auto';
        }
        await sql(bd, 'INSERT OR IGNORE INTO mensajes (wamid, telefono, quien, texto, prueba, detalle) VALUES (?, ?, ?, ?, ?, ?)', [ev.id, ev.de, quien, ev.texto || `[${ev.clase}]`, prueba ? 1 : 0, JSON.stringify({ clase: ev.clase })]);
        hechos.push('negocio');
        continue;
      }
      if (!ev.de) continue;
      const nuevo = await sql(bd, 'INSERT OR IGNORE INTO mensajes (wamid, telefono, quien, texto, prueba) VALUES (?, ?, ?, ?, ?) RETURNING id', [ev.id, ev.de, 'paciente', ev.texto || `[${ev.clase}]`, prueba ? 1 : 0]);
      if (!nuevo.length) { hechos.push('repetido'); continue; }               // WhatsApp a veces manda dos veces lo mismo
      if (ev.clase === 'audio' && ev.media && (ensayo || !prueba || (cfg.solo_a || []).includes(ev.de))) {
        const oido = await escucharAudio(cfg, ev.media);
        if (oido.texto) {
          ev.texto = '[Nota de voz] ' + oido.texto; ev.deVoz = true;
          await sql(bd, 'UPDATE mensajes SET texto = ?, detalle = ? WHERE id = ?', [ev.texto, JSON.stringify({ audio_segundos: oido.segundos }), nuevo[0].id]);
        } else hechos.push('audio no entendido: ' + oido.motivo);
      }
      if (!ensayo && prueba && !(cfg.solo_a || []).includes(ev.de)) { hechos.push('fuera de prueba'); continue; }
      if ((cfg.no_contesta || []).includes(ev.de)) { hechos.push('no contesta'); continue; }
      // Coexistencia: si una persona del negocio escribió en este chat hace menos de N minutos, ella atiende.
      // Si ya pasaron N minutos sin que escriba, Sofía retoma en cuanto el paciente vuelve a escribir.
      const minutos = cfg.minutos_persona || 5;
      const silencio = await sql(bd, "SELECT 1 FROM mensajes WHERE telefono = ? AND quien = 'negocio' AND creado > strftime('%Y-%m-%dT%H:%M:%SZ','now', ?) LIMIT 1", [ev.de, `-${minutos} minutes`]);
      if (silencio.length) { hechos.push('lo atiende el negocio'); continue; }
      // Pausa desde su panel: el mensaje se guarda y ella lo ve en su WhatsApp; su asistente no contesta.
      if (recepcion.enPausa(conf.pausa, 'whatsapp', negocio.zona)) { hechos.push('en pausa'); continue; }

      let texto;
      let registro = { gasto: [], acciones: [] };
      if (ev.clase !== 'text' && !ev.texto) {
        texto = 'Por aquí solo puedo leer mensajes escritos. ¿Me lo escribe, por favor?';
      } else {
        const historial = await sql(bd, "SELECT quien, texto, detalle, creado FROM mensajes WHERE telefono = ? AND quien IN ('paciente','sofia','negocio') AND creado > strftime('%Y-%m-%dT%H:%M:%SZ','now','-24 hours') ORDER BY id DESC LIMIT 30", [ev.de]);
        historial.reverse();
        const primero = historial.filter((m) => m.quien !== 'paciente').length === 0;
        // Primer mensaje: si solo saluda ("hola", "buenas tardes"), va el saludo fijo. Si ya dice lo que necesita
        // (un dolor, una cita), no se le ignora: el asistente se presenta y lo atiende en la misma respuesta (Kid, 11-dic-2026).
        const soloSaluda = /^\W*(hola|buen[oa]s?( d[ií]as| tardes| noches)?|qu[eé] tal|saludos|hi|hello)\W*$/i.test(String(ev.texto || '').trim());
        if (primero && cfg.saludo && soloSaluda) {
          texto = cfg.saludo;
        } else {
          const viva = await instruccionesVivas(cfg, conf.instrucciones);
          if (!viva.texto) throw new Error('sin instrucciones');
          const r = await contestar({ instrucciones: viva.texto.replace(/\{\{pausa\}\}/g, 'no').replace(/\{\{system__caller_id\}\}/g, ev.de), cfg, cliente, telefono: ev.de, nombrePerfil: ev.nombre, historial, prueba, notaPaciente: await recepcion.notaParaAsistente(bd, ev.de, prueba ? 1 : 0), avisoSistema: primero ? '[Aviso del sistema, no lo escribió el paciente: es su primer mensaje. Empieza presentándote en una frase corta, como en tu saludo. Si no dio su nombre: en esta respuesta di que con gusto le ayuda con lo que pidió (nómbralo en pocas palabras) y pregúntale su nombre, y nada más; lo atiendes en tu siguiente respuesta. Si dio su nombre, o si es una urgencia, atiéndelo ya en esta misma respuesta.]' : undefined, fechaTexto: recepcion._piezas.enPalabras(new Intl.DateTimeFormat('sv-SE', { timeZone: negocio.zona || 'America/Mexico_City', dateStyle: 'short', timeStyle: 'short' }).format(new Date()).replace(' ', 'T')) });
          texto = r.texto; registro = r.registro;
          // El enlace del mapa va siempre exacto (el modelo a veces lo reescribe): se cambia por el de su ficha.
          if (negocio.mapa && texto) texto = texto.replace(/https?:\/\/(www\.)?(google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl\/maps)\S*/gi, negocio.mapa);
        }
      }
      if (!texto) { hechos.push('sin respuesta'); continue; }
      const wamid = ensayo ? 'ensayo-' + ahoraIso() + Math.random() : await enviar(cfg, ev.de, texto);
      if (ensayo) textos.push({ texto, acciones: registro.acciones, gasto: registro.gasto });
      const guardado = await sql(bd, 'INSERT INTO mensajes (wamid, telefono, quien, texto, prueba, detalle) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', [wamid || 'sofia-' + ahoraIso() + Math.random(), ev.de, 'sofia', texto, prueba ? 1 : 0, JSON.stringify(registro)]);
      hechos.push('contestó');
      // Si Sofía dejó una pregunta, se programa UN aviso para darle seguimiento si el paciente no contesta.
      if (!ensayo && (ev.clase === 'text' || ev.deVoz) && texto.includes('?') && guardado.length) hechos.push(await programarSeguimiento(cfg, cliente, ev.de, guardado[0].id));
    }
    res.status(200).json(ensayo ? { ok: true, hechos, textos } : { ok: true, hechos });
  } catch (e) {
    console.error('[whatsapp-recepcion]', cliente, e.message);
    res.status(200).json({ ok: false });   // a WhatsApp siempre 200: si no, reintenta y se duplica
  }
};
module.exports._piezas = { eventos, token, contestar, HERRAMIENTAS };
