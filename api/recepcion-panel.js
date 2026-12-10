// PANEL DEL NEGOCIO (Recepciones a Volumen, 1-dic-2026): lo que ve quien atiende el negocio (ej. la doctora).
// GET  ?c=<cliente>&k=<firma>&v=<vence>   → sus citas por confirmar, próximas y recados
// POST {c,k,v,accion,id}                   → confirmar | no_puedo | cancelar | recado_listo
// Se entra con el link que llega en cada aviso (firmado, vence a los 90 días; cada aviso trae uno nuevo).
// Muestra (?muestra=1): solo los datos de prueba, para enseñar el panel sin tocar nada real.
// Este repositorio es público: aquí no vive ningún dato del cliente.
const crypto = require('crypto');

function base(cliente) {
  let mapa = {};
  try { mapa = JSON.parse(process.env.RECEPCION_BASES || '{}'); } catch (e) { mapa = {}; }
  return /^[a-z0-9-]{2,40}$/.test(cliente || '') ? mapa[cliente] : null;
}
function firma(cliente, vence) {
  return crypto.createHmac('sha256', String(process.env.CF_D1_TOKEN || '') + ':panel-recepcion').update(cliente + ':' + vence).digest('hex').slice(0, 32);
}
function valida(cliente, k, v) {
  if (!/^\d{10}$/.test(String(v || '')) || Number(v) * 1000 < Date.now()) return false;
  const a = Buffer.from(String(k || '')), b = Buffer.from(firma(cliente, v));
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
    req.on('data', (c) => { s += c; if (s.length > 4000) req.destroy(); });
    req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch (e) { ok({}); } });
    req.on('error', () => ok({}));
  });
}
function hoyLocal(zona) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
// Link nuevo de 90 días (lo usa api/recepcion.js en cada aviso).
function link(cliente) {
  const v = String(Math.floor(Date.now() / 1000) + 90 * 86400);
  return `https://moondigitalia.com/panel/${cliente}?k=${firma(cliente, v)}&v=${v}`;
}

const ACCIONES = {
  confirmar: ["UPDATE citas SET estado = 'confirmada', cambiado = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ? AND prueba = ? AND estado = 'por_confirmar'", 'Cita confirmada'],
  no_puedo: ["UPDATE citas SET estado = 'no_puede', cambiado = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ? AND prueba = ? AND estado = 'por_confirmar'", 'Horario liberado'],
  cancelar: ["UPDATE citas SET estado = 'cancelada', cambiado = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ? AND prueba = ? AND estado IN ('por_confirmar','confirmada')", 'Cita cancelada'],
  recado_listo: ["UPDATE recados SET estado = 'atendido' WHERE id = ? AND prueba = ? AND estado = 'nuevo'", 'Recado atendido'],
};

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  require('./_google-cal.js').usar(req);
  const d = req.method === 'POST' ? await leer(req) : (req.query || {});
  const cliente = String(d.c || '');
  const bd = base(cliente);
  const muestra = String(d.muestra || '') === '1';
  if (!bd || (!muestra && !valida(cliente, d.k, d.v))) { res.status(401).json({ ok: false, vencido: !!bd }); return; }
  const prueba = muestra ? 1 : 0;
  try {
    const cfg = JSON.parse((await sql(bd, "SELECT valor FROM config WHERE clave = 'negocio'")).filas[0].valor);
    if (req.method === 'POST') {
      const a = ACCIONES[d.accion];
      if (!a || !/^\d{1,9}$/.test(String(d.id || ''))) { res.status(400).json({ ok: false }); return; }
      const r = await sql(bd, a[0], [Number(d.id), prueba]);
      if (r.cambios && d.accion !== 'recado_listo') {   // su Google Calendar queda igual que su panel
        const c = (await sql(bd, 'SELECT id, estado, gcal, nombre, motivo FROM citas WHERE id = ?', [Number(d.id)])).filas[0];
        if (c) await require('./recepcion.js').alCalendario(bd, cfg, c, c.estado, prueba);
      }
      // El aviso al paciente (confirmación, cancelación u "otro horario") sale cuando su canal esté conectado; queda anotado.
      res.status(200).json({ ok: !!r.cambios, texto: r.cambios ? a[1] : 'Ya estaba hecho' });
      return;
    }
    const hoy = hoyLocal(cfg.zona);
    const citas = (await sql(bd, `SELECT id, inicio, fin, tipo, nombre, telefono, whatsapp, motivo, notas, estado FROM citas
      WHERE prueba = ? AND estado IN ('por_confirmar','confirmada') AND inicio >= ? ORDER BY inicio LIMIT 60`, [prueba, hoy])).filas;
    const recados = (await sql(bd, `SELECT id, nombre, telefono, recado, urgente, creado FROM recados WHERE prueba = ? AND estado = 'nuevo' ORDER BY urgente DESC, id DESC LIMIT 40`, [prueba])).filas;
    res.status(200).json({ ok: true, negocio: cfg.nombre, muestra, citas, recados });
  } catch (e) {
    console.error('[panel]', cliente, e.message);
    res.status(200).json({ ok: false, error: 'No pudimos cargar tu panel. Intenta de nuevo en un momento.' });
  }
};
module.exports.link = link;
