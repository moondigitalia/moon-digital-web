# moondigitalia.com · reglas para trabajar aquí

Este repositorio es PÚBLICO: nada de llaves, conocimiento interno ni datos de clientes en el código.

## Reusar antes de construir (Kid, 11-nov-2026)
Pasó: la Oficina (`/oficina`) rehízo a mano un CRM que el Tablero (`/tablero`) ya tenía bien resuelto (orden, fotos,
botón de editar, documentos) y se perdieron horas en lo que ya funcionaba.
1. Antes de hacer cualquier pantalla, revisar si el Tablero ya la tiene. Si la tiene, se ABRE la del Tablero encima del
   mapa, en la misma página: `T.abrir({ tipo: '<capa>' })` desde `oficina/oficina.js`; al cerrarla se vuelve al mapa.
   Nunca se copia ni se rehace.
2. La Oficina solo agrega lo que no existe en otro lado: el mapa para mirar, sus alertas y la Librería.
3. Las reglas de pantalla que ya se aprendieron en el Tablero valen igual aquí (ver `pruebas/centro/LEEME.md`):
   nada aparece "desde transparente", letras de campos de 16 px, la página no se mueve con el teclado.

## Un solo link: la Oficina ES el inicio del Tablero (Kid, 13-nov-2026)
- `/tablero` abre el mapa con los monitos; `/oficina` redirige ahí. Ya no hay dos páginas que se brinquen.
- El mapa vive en su propia caja (sombra) dentro del Tablero: `oficina/oficina.js` (panel y toques) + `oficina/piel.js`
  (el dibujo, intacto). Sus estilos no tocan al Tablero ni el Tablero a ellos.
- Los embajadores nunca ven el mapa (enseña dinero): siguen con su propia pantalla.
- Mientras una pantalla del Tablero está abierta encima, los monitos se pausan (celulares lentos).
- Panel de abajo con POCO texto y en orden (Kid, 13-nov-2026): al abrir, un vistazo de 4 renglones que llevan a su
  cuarto; lo largo (alertas, lo que pagamos, gasto) vive en el cuarto Estado. Lo que escribe una persona (nombre, `para`,
  teléfono) vive en el cajón `a_mano` de la base: el robot de cada hora nunca lo toca.

## Jueces antes de publicar
- Oficina: `bash pruebas/oficina/correr.sh` (las 6 reglas en 15 pantallas, reducir movimiento y procesador lento, y la
  piel 3D: monitos ≥ 12 px al ver todo, 160 px de cerca, nombres sin encimarse). La piel vive en `oficina/piel.js`:
  se enchufa encima.
- Tablero: `pruebas/centro/LEEME.md` (sus jueces abren las pantallas como lo hace el mapa: `abrir({ tipo })`).
- Si se toca la unión (`oficina/oficina.js` o el arranque del Tablero): los dos, Oficina y Tablero.
- Solo se corre el juez del área que tocó el cambio.

## Archivero: lo que llega por WhatsApp no se pierde (Kid, 23-nov-2026)
- El cuarto Estado ahora es el **Archivero** (id `cerrado` en el mapa). Arriba: subir archivos + lo último que llegó;
  "Cómo va MOON" (alertas, pagos, gasto) a un toque dentro del mismo cuarto.
- Subir = la pantalla `archivero` del Tablero (`T.abrir({ tipo: 'archivero' })`): un buscador "¿Para quién es?" (el
  mismo del CRM: escribes y salen), varios archivos a la vez, una línea opcional "¿para qué?". Todo cae en UN montón:
  sección `recibido` de la ficha de esa persona (o `moon`). Nada de secciones nuevas: el orden lo pone Claude.
- "¿Qué hay nuevo?": documentos `seccion='recibido'` sin `resumen` en `fuente`. Claude los baja con
  `herramientas/archivero-leer.py` (llave en la tabla `claves_claude` de moon-crm, nunca en el código), los lee y guarda
  lo que entendió con `UPDATE documentos SET fuente = json_set(fuente, '$.resumen', ?) WHERE id = ?`. Ese resumen sale
  en el Archivero y en la ficha. Si el archivo parece de otro cliente, se avisa antes de moverlo.
- Tope por archivo: 25 MB (la base). Lo más grande se avisa en pantalla; no se sube a medias.

## Correcciones de clientes de Recepciones (Kid, 10-dic-2026)
- En su panel, el cliente toca un mensaje de su asistente → "Esto no estuvo bien" → escribe qué debió hacer. Se guarda en
  la tabla `correcciones` de SU base (D1 de ese cliente) y la Oficina lo avisa como alerta.
- Para resolver: leer `SELECT id, canal, ref, mensaje, texto FROM correcciones WHERE estado = 'recibido' AND prueba = 0`;
  ref es `telefono|dia` (WhatsApp) o `llamada|<id>`. Arreglar en la plantilla (si sirve a todos) o en las instrucciones
  del cliente, probar, y cerrar con `UPDATE correcciones SET estado = 'corregido', respuesta = '<qué cambió, en una línea>' WHERE id = ?`.
  Si no se puede, `respuesta` dice por qué y qué otra opción hay. El cliente lo ve en su panel.
