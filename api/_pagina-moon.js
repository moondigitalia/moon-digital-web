// Molde de página sencilla de MOON (azul y blanco, logo blanco arriba). Lo usan las páginas que ve un cliente o quien va con él.
const css = `@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@500;600;700&display=swap');
:root{--azul:#0c347c;--blanco:#fff;--tinta:#10172a}
*{box-sizing:border-box}html,body{margin:0;background:var(--blanco)}
body{font-family:'IBM Plex Sans',system-ui,sans-serif;font-weight:500;font-size:18px;line-height:1.5;color:var(--tinta)}
header{background:var(--azul);color:var(--blanco);padding:1.4rem 1.25rem 1.6rem;border-radius:0 0 2rem 2rem}
header img{height:34px;display:block;margin-bottom:1rem}
header h1{margin:0;font-size:1.5rem;font-weight:700;line-height:1.25}
header p{margin:.4rem 0 0;font-size:1.05rem;opacity:.95}
main{max-width:34rem;margin:0 auto;padding:.4rem 1.25rem 2.5rem}
h2{color:var(--azul);font-size:1.2rem;font-weight:700;margin:1.8rem 0 .4rem;display:flex;gap:.6rem;align-items:center}
h2 .n{display:inline-grid;place-items:center;width:2rem;height:2rem;border-radius:50%;background:var(--azul);color:var(--blanco);font-size:1rem;flex:none}
ol{padding-left:1.3rem;margin:.3rem 0}li{margin:.5rem 0}p{margin:.5rem 0}b{font-weight:700}
.cod{font-family:ui-monospace,monospace;font-weight:700;font-size:1.15rem;letter-spacing:.04em;color:var(--azul);user-select:all;white-space:nowrap}
.dir{display:block;margin:.5rem 0;font-family:ui-monospace,monospace;font-weight:700;font-size:1rem;color:var(--azul);word-break:break-all;user-select:all}
.nota{border-left:4px solid var(--azul);padding:.2rem 0 .2rem .9rem;margin:.8rem 0}
.bien{color:#0a6b2d;font-weight:700}.mal{color:#a31515;font-weight:700}
label{display:block;margin:1.2rem 0 .3rem;font-weight:700}
input{width:100%;padding:.85rem 1.1rem;font:inherit;font-size:16px;border:2px solid #c9d3e6;border-radius:999px;color:var(--tinta)}
input:focus{outline:none;border-color:var(--azul)}
button,a.boton{display:inline-block;margin-top:.9rem;padding:.9rem 1.7rem;font:inherit;font-weight:700;border:0;border-radius:999px;background:var(--azul);color:var(--blanco);text-decoration:none;cursor:pointer}`;

module.exports = (titulo, subtitulo, cuerpo) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="theme-color" content="#0c347c"><title>${titulo} · MOON Digital</title><style>${css}</style></head>
<body><header><img src="https://moondigitalia.com/img/logo-blanco.webp" alt="MOON Digital"><h1>${titulo}</h1>${subtitulo ? `<p>${subtitulo}</p>` : ''}</header><main>${cuerpo}</main></body></html>`;
