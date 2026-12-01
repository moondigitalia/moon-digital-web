// AVISO DE PRIVACIDAD DE CADA NEGOCIO con recepcionista de MOON (1-dic-2026).
// https://moondigitalia.com/privacidad/<cliente>
// El texto es de la plantilla; los datos del negocio (responsable, domicilio, correo) viven en SU base, nunca aquí
// (este repositorio es público). Si un negocio no tiene sus datos completos, no se publica nada a medias.
function base(cliente) {
  let mapa = {};
  try { mapa = JSON.parse(process.env.RECEPCION_BASES || '{}'); } catch (e) { mapa = {}; }
  return /^[a-z0-9-]{2,40}$/.test(cliente || '') ? mapa[cliente] : null;
}
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

module.exports = async (req, res) => {
  const cliente = String((req.query || {}).c || '');
  const bd = base(cliente);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (!bd) { res.status(404).send('<!doctype html><meta charset="utf-8"><p>Aviso no encontrado.</p>'); return; }
  let cfg, a;
  try {
    const { CF_ACCOUNT_ID, CF_D1_TOKEN } = process.env;
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/d1/database/${bd}/query`, {
      method: 'POST', headers: { Authorization: `Bearer ${CF_D1_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql: "SELECT clave, valor FROM config WHERE clave IN ('negocio','aviso')" }), signal: AbortSignal.timeout(10000),
    });
    const j = await r.json();
    const m = Object.fromEntries(j.result[0].results.map((f) => [f.clave, JSON.parse(f.valor)]));
    cfg = m.negocio; a = m.aviso;
  } catch (e) { res.status(503).send('<!doctype html><meta charset="utf-8"><p>Intenta de nuevo en un momento.</p>'); return; }
  if (!a || !a.responsable || !a.domicilio || !a.correo) { res.status(404).send('<!doctype html><meta charset="utf-8"><p>Aviso en preparación.</p>'); return; }
  res.setHeader('Cache-Control', 's-maxage=600');
  const n = esc(cfg.nombre);
  res.status(200).send(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark"><title>Aviso de privacidad · ${n}</title>
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@500;700;800&display=swap" rel="stylesheet">
<style>:root{--fondo:#f3efe9;--tinta:#1d1d22;--suave:#4d4d56;--cobalto:#0b4fd6}@media (prefers-color-scheme:dark){:root{--fondo:#16171b;--tinta:#efedea;--suave:#c3c1c8;--cobalto:#78aefc}}
body{margin:0;background:var(--fondo);color:var(--tinta);font:600 17px/1.55 Manrope,system-ui,sans-serif}main{max-width:720px;margin:0 auto;padding:28px 20px 48px}
h1{font-size:28px;line-height:1.15;margin:0 0 4px}h2{font-size:19px;margin:26px 0 6px;color:var(--cobalto)}p,li{color:var(--suave)}small{color:var(--suave)}</style></head><body><main>
<h1>Aviso de privacidad</h1><small>${n} · actualizado el ${esc(a.fecha)}</small>
<h2>Quién cuida tus datos</h2>
<p>${esc(a.responsable)}, responsable del consultorio ${n}, con domicilio en ${esc(a.domicilio)}, es quien decide sobre tus datos personales. Para cualquier duda o solicitud sobre ellos escribe a ${esc(a.correo)}.</p>
<h2>Qué datos usamos</h2>
<p>Tu nombre, tu teléfono, si tienes WhatsApp y el motivo de tu cita. El motivo puede decir algo de tu salud: es un dato sensible y solo lo usamos con tu consentimiento, que te pedimos al inicio de la llamada.</p>
<h2>Para qué</h2>
<ul><li>Apartar, confirmar, cambiar o cancelar tus citas.</li><li>Avisarte por mensaje sobre tu cita.</li><li>Atender tus recados y, si es una urgencia, comunicarte con el consultorio.</li></ul>
<p>No usamos tus datos para publicidad ni los vendemos.</p>
<h2>Quién nos ayuda</h2>
<p>La recepcionista con inteligencia artificial que contesta las llamadas del consultorio la opera MOON Digital, que cuida tus datos por cuenta de ${n} y solo para lo de arriba. Para funcionar usa servicios de voz, telefonía, mensajería, almacenamiento y calendario (como ElevenLabs, Twilio, Meta, Google, Cloudflare y Vercel), algunos fuera de México. Ninguno puede usar tus datos para otra cosa.</p>
<h2>Cuánto tiempo</h2>
<p>Las grabaciones de las llamadas se borran a los 90 días. El resumen y los datos de tu cita se guardan mientras seas paciente o hasta que pidas que se borren.</p>
<h2>Tus derechos</h2>
<p>Puedes pedir ver, corregir o borrar tus datos, oponerte a que los usemos o retirar tu consentimiento escribiendo a ${esc(a.correo)} con tu nombre y tu teléfono. Te contestamos en un máximo de 20 días hábiles.</p>
<h2>Cambios</h2>
<p>Si este aviso cambia, lo verás en esta misma página.</p>
</main></body></html>`);
};
