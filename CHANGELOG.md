# Historial de cambios

Novedades de cada versión de [MathEditor](https://matheditor.jfcoronel.org). La versión
en uso aparece en el pie de la página.

## 1.4.0 — 2026-12-18

- **Crear y borrar ecuaciones** desde el visor del documento (.docx y .odt).
  «Nueva ecuación» deja elegir en el documento dónde va (una línea marca el sitio,
  antes o después de cada párrafo); allí se escribe la del editor como ecuación aparte,
  con el formato de las demás, y queda elegida para seguir escribiéndola. «Borrar»
  quita la que se edita, con su párrafo si estaba sola. Las dos cosas se pueden
  deshacer.
- **Presentaciones** de PowerPoint (.pptx) e Impress (.odp): se abren con el botón
  «Abrir documento o presentación» (antes «Editar ecuaciones de un documento») y
  se ven en un visor propio, diapositiva a diapositiva, con su fondo, sus imágenes,
  sus líneas y su texto. Sus ecuaciones se cambian, se crean y se borran como en
  los documentos. Una ecuación nueva queda centrada en el punto de la diapositiva
  que se pulse.
- Se pueden abrir documentos y presentaciones **sin ecuaciones**, para crear la
  primera.
- El diálogo para abrir el documento ya no deja en gris, en macOS, el último
  archivo guardado desde la app.
- En la **línea de comandos** y el **servidor MCP**, listar y cambiar ecuaciones
  (`list`/`set`, `list_equations`/`set_equation`) funciona también con .pptx y
  .odp. Convertir sigue siendo solo para .docx y .odt.
- El navegador de ecuaciones sale en todos los documentos, no solo en los largos.
  Así no aparece y desaparece al crear o borrar ecuaciones. Se puede ocultar con
  su botón.

## 1.3.2 — 2026-12-09

- Los documentos que escribe MathEditor (al convertir, al devolver a código y al
  cambiar una ecuación) ya no llevan entradas de carpeta dentro del archivo
  (`word/`, `word/media/`…). Word no las escribe, y un lector estricto podría
  quejarse.

## 1.3.1 — 2026-12-09

- **Documentos grandes** en la línea de comandos y el servidor MCP: cambiar una
  ecuación de un documento con 7 MB de texto interno tardaba más de diez minutos y
  ahora tarda unos ocho segundos. Listar las ecuaciones también es más rápido.
- El servidor MCP atiende las llamadas sobre un mismo documento de una en una: si un
  asistente cambia varias ecuaciones a la vez, ya no se pierde ninguno de los cambios.

## 1.3.0 — 2026-12-04

- **Publicado en npm** como
  [`@jfcoronel/matheditor`](https://www.npmjs.com/package/@jfcoronel/matheditor): la
  línea de comandos y el servidor MCP se usan sin descargar el repositorio
  (`npx @jfcoronel/matheditor …`).
- Orden `matheditor mcp` para arrancar el servidor MCP desde el mismo paquete.
- Las fuentes distintas de la de por defecto son opcionales en el paquete; si falta
  una, el mensaje dice cómo instalarla.

## 1.2.0 — 2026-12-04

- **Servidor MCP** (`cli/mcp.js`): las órdenes de la línea de comandos como
  herramientas para asistentes de IA (Claude Code, Claude Desktop y otros). Con
  instrucciones de uso propias, la imagen de cada ecuación para que el asistente la
  vea y cambio de fuente sin reiniciar. Cómo conectarlo, en el README.

## 1.1.0 — 2026-12-04

- **Línea de comandos** (`cli/matheditor.js`): convertir, listar, cambiar y
  devolver a código las ecuaciones de un `.docx` o `.odt`, y dibujar ecuaciones
  sueltas, sin navegador. Con salida en JSON y los errores de MathJax, para que la
  use también una IA. Los documentos son iguales a los de la web.
- Al convertir un documento, las ecuaciones en línea guardan su estilo: al
  editarlas después ya no se vuelven de bloque (más grandes).

## 1.0.1 — 2026-12-04

- Navegador de ecuaciones: todas las miniaturas a la misma escala (las de una sola
  línea salían al doble de tamaño).
- Licencia MIT: MathEditor es software libre.
- README nuevo, con capturas y explicación de uso.

## 1.0.0 — 2026-12-04

Primera versión estable: lo que ya hacía la 0.12, revisado y más ligero.

- Arranca más deprisa: lo que solo se usa a veces (escritura a mano, conversión y
  edición de documentos, visor) se carga al usarlo, y las librerías van aparte, así
  que una versión nueva solo descarga el código que cambia.
- MathJax 4.1.3 y dependencias al día.
- Este historial, enlazado desde el pie.

## 0.12.0 — 2026-12-04

- Cambiar de fuente ya no recarga la página, tampoco al abrir una ecuación guardada
  con otra fuente. Al editar un documento, el cambio de fuente se guarda en él.
- Conversión de documentos: las fórmulas con error ya no gastan número, la
  numeración queda sin huecos.
- Los mensajes de error salen en el idioma de la interfaz, también el comentario que
  se deja en el documento junto a una fórmula con error.

## 0.11.0 — 2026-12-04

- **Funciona sin conexión**, MathJax incluido. La fuente por defecto viene guardada;
  las demás se guardan al elegirlas con conexión.
- Con un documento abierto, el visor (o la lista de ecuaciones) está siempre a la
  vista. Al pulsar una ecuación, el cursor va al campo Fuente y la página sube hasta
  él; al guardar solo cambia la imagen de esa ecuación.
- **Navegador de ecuaciones** en los documentos largos: lleva a cada una y la
  resalta, con su página, una miniatura y un buscador.
- Disposición horizontal (imagen a la izquierda, código a la derecha) o vertical,
  con un botón en la cabecera. El código largo se parte en líneas.

## 0.10.0 — 2026-12-03

- En `.docx` y `.odt` la ecuación se elige pulsándola en el propio documento, con
  sus páginas numeradas como en Word o Writer. La lista queda para el resto de
  formatos.
- Botones de documentos reordenados: primero editar, después el conversor.

## 0.9.0 — 2026-12-03

- **Editar ecuaciones dentro de un documento** (`.docx` y `.odt`, en Chrome y Edge):
  se elige la ecuación, se edita y se guarda sola en el original mientras se escribe.
- Si el documento cambia por fuera (en Word, por ejemplo) se recarga solo y se sigue
  con la misma ecuación.
- Deshacer paso a paso, y la sesión se puede reanudar tras recargar la página.

## 0.8.2 — 2026-12-03

- Selector de color igual en todos los sistemas, con paleta propia y «Otro color…».
- «SVG, PNG → código» recupera también las ecuaciones pegadas como PNG en los
  documentos.

## 0.8.1 — 2026-12-03

- El PNG exportado guarda el código de la ecuación: se puede abrir suelto o desde un
  documento y volver a editar.
- Descargar y Copiar con un desplegable de formato, en una sola línea.

## 0.8.0 — 2026-12-02

- **Copiar al portapapeles** en SVG (Pages, LibreOffice), PNG (Word, LibreOffice) o
  MathML (Word la convierte en ecuación editable).
- Descarga en PNG.
- Color y estilo (bloque o en línea) de la ecuación.

## 0.7.1 — 2026-11-05

- Botón para copiar el código LaTeX o AsciiMath.

## 0.7.0 — 2026-11-05

- **Escritura a mano**: se dibuja la ecuación y Gemini la convierte en código, con la
  API key del propio usuario.

## 0.6.1 — 2026-09-15

- Las ecuaciones con paréntesis grandes ya no se dan por erróneas al convertir.

## 0.6.0 — 2026-09-15

- Conversión de vuelta: las imágenes de un documento vuelven a ser `$$…$$`.
- El resultado se guarda junto al original, como `*_svg` o `*_code`.

## 0.5.0 — 2026-09-14

- **Conversión de documentos** (`.docx` y `.odt`): cada `$$…$$` (LaTeX) y `$$$…$$$`
  (AsciiMath) se sustituye por su imagen SVG, numerada. Las fórmulas con error
  quedan marcadas con un comentario.

## 0.4.0 — 2026-07-29

- Nombre de la ecuación, guardado en el SVG.

## 0.3.0 — 2026-06-05

- Recuerda la fuente y el tamaño, y se pueden soltar varios archivos a la vez.

## 0.2.x — 2026-05-19 a 2026-06-05

- MathJax 4.1 y sus fuentes matemáticas.
- Botones sobre la imagen y atajo Cmd/Ctrl+S para descargar.
- Se puede instalar como aplicación (PWA).

## 0.1 — 2026-05-08 a 2026-05-12

- Primeras versiones: editor de LaTeX con vista previa y exportación a SVG,
  AsciiMath, CodeMirror, tamaño del texto, tema claro y oscuro, inglés y español.
