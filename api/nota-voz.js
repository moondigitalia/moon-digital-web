// NOTAS DE VOZ DE LOS CUESTIONARIOS (16-dic-2026).
// En las preguntas abiertas la persona puede picar el micrófono y dejar una nota de voz en vez de escribir.
// La página la parte en pedazos chicos y los manda uno por uno aquí (POST); si un pedazo falla, lo vuelve a mandar
// solo, y mandar dos veces el mismo pedazo no duplica nada. Todo se guarda en la base moon-cuestionarios
// (tabla notas_voz), la misma de las respuestas. Para escucharla: GET /api/nota-voz?nota=<id> (el id es largo y
// al azar; no hay forma de listar notas desde aquí).
// Usa las variables propias de MOON: CF_ACCOUNT_ID y CF_D1_TOKEN. Nunca llaves de un proyecto de cliente.
const BASE = '815fc6e5-71ed-4f8c-b7e2-4e66615e8688'; // moon-cuestionarios
const PERMITIDOS = /^https:\/\/(www\.)?moondigitalia\.com$|^https:\/\/moon-digital-web(-[a-z0-9-]+)?\.vercel\.app$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const NOMBRE = /^[a-z0-9-]{1,40}$/;
const ID = /^[a-z0-9]{16,40}$/;
const TIPOS = { webm: 'audio/webm', mp4: 'audio/mp4', ogg: 'audio/ogg' };
const MAX_PARTES = 45;          // ~2 MB por nota: 5 minutos a 32 kbps caben de sobra.
const MAX_PEDAZO = 70000;       // letras base64 por pedazo (la base acepta sentencias de hasta ~100 KB).

async function d1(sql, params) {
  const { CF_ACCOUNT_ID, CF_D1_TOKEN } = process.env;
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/d1/database/${BASE}/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${CF_D1_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sql, params: params || [] }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.success) throw new Error('d1 ' + r.status + ' ' + JSON.stringify(j.errors || '').slice(0, 200));
  return (j.result && j.result[0] && j.result[0].results) || [];
}

let tablaLista = false;
async function asegurarTabla() {
  if (tablaLista) return;
  await d1(`CREATE TABLE IF NOT EXISTS notas_voz (
    nota TEXT, parte INTEGER, total INTEGER, cliente TEXT, cuestionario TEXT, sesion TEXT, pregunta TEXT,
    tipo TEXT, segundos INTEGER, datos TEXT, creado TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (nota, parte))`);
  tablaLista = true;
}

function leerCrudo(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(JSON.stringify(req.body));
  if (typeof req.body === 'string') return Promise.resolve(req.body);
  return new Promise((ok, mal) => {
    let s = '';
    req.on('data', c => { s += c; if (s.length > 120000) { mal(new Error('grande')); req.destroy(); } });
    req.on('end', () => ok(s));
    req.on('error', mal);
  });
}

async function servir(req, res) {
  const url = new URL(req.url, 'http://x');
  const nota = url.searchParams.get('nota') || '';
  if (!ID.test(nota)) { res.status(400).end(); return; }
  let filas;
  try { filas = await d1('SELECT parte, total, tipo, datos FROM notas_voz WHERE nota = ? ORDER BY parte', [nota]); }
  catch (e) { res.status(502).end(); return; }
  if (!filas.length || filas.length !== filas[0].total) { res.status(404).end(); return; }
  const buf = Buffer.concat(filas.map(f => Buffer.from(f.datos, 'base64')));
  res.setHeader('Content-Type', TIPOS[filas[0].tipo] || 'application/octet-stream');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=600');
  res.setHeader('X-Robots-Tag', 'noindex');
  // El iPhone pide el audio por partes ("Range") para poder reproducirlo.
  const rango = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (rango) {
    let ini = rango[1] === '' ? buf.length - Number(rango[2]) : Number(rango[1]);
    let fin = rango[1] !== '' && rango[2] !== '' ? Number(rango[2]) : buf.length - 1;
    if (ini < 0) ini = 0;
    if (fin >= buf.length) fin = buf.length - 1;
    if (ini > fin) { res.setHeader('Content-Range', `bytes */${buf.length}`); res.status(416).end(); return; }
    res.setHeader('Content-Range', `bytes ${ini}-${fin}/${buf.length}`);
    res.setHeader('Content-Length', fin - ini + 1);
    res.status(206);
    if (req.method === 'HEAD') { res.end(); return; }
    res.end(buf.subarray(ini, fin + 1));
    return;
  }
  res.setHeader('Content-Length', buf.length);
  res.status(200);
  if (req.method === 'HEAD') { res.end(); return; }
  res.end(buf);
}

module.exports = async (req, res) => {
  if (req.method === 'GET' || req.method === 'HEAD') return servir(req, res);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).json({ ok: false }); return; }
  const origen = req.headers.origin || '';
  if (origen && !PERMITIDOS.test(origen)) { res.status(403).json({ ok: false }); return; }
  if (!process.env.CF_ACCOUNT_ID || !process.env.CF_D1_TOKEN) { res.status(503).json({ ok: false, falta: 'buzón sin conectar' }); return; }
  let d;
  try { d = JSON.parse(await leerCrudo(req)); } catch (e) { res.status(400).json({ ok: false }); return; }
  const parte = Number(d.parte), total = Number(d.total), segundos = Math.max(0, Math.min(600, Math.round(Number(d.segundos) || 0)));
  if (!NOMBRE.test(d.cliente || '') || !NOMBRE.test(d.cuestionario || '') || !ID.test(d.nota || '')
    || !/^[a-z0-9]{8,32}$/.test(d.sesion || '') || !/^[0-9a-z]{1,8}$/.test(d.pregunta || '')
    || !TIPOS[d.tipo] || !Number.isInteger(parte) || !Number.isInteger(total)
    || total < 1 || total > MAX_PARTES || parte < 0 || parte >= total
    || typeof d.datos !== 'string' || !d.datos.length || d.datos.length > MAX_PEDAZO || !/^[A-Za-z0-9+/=]+$/.test(d.datos)) {
    res.status(400).json({ ok: false }); return;
  }
  try {
    await asegurarTabla();
    await d1(`INSERT OR REPLACE INTO notas_voz (nota, parte, total, cliente, cuestionario, sesion, pregunta, tipo, segundos, datos)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, [d.nota, parte, total, d.cliente, d.cuestionario, d.sesion, d.pregunta, d.tipo, segundos, d.datos]);
    res.status(200).json({ ok: true });
  } catch (e) {
    console.log('NOTA-VOZ-ERROR', String(e).slice(0, 300));
    res.status(502).json({ ok: false });
  }
};
