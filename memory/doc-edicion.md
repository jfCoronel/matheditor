---
name: doc-edicion
description: Edición de una ecuación dentro de un .docx/.odt guardando sobre el original; decisiones y límites (Word abierto, imágenes compartidas, recarga por la fuente)
metadata:
  type: project
---

Desde la 0.9: «Editar ecuaciones de un documento» (desde diciembre de 2026, «Abrir
documento o presentación», decidido por el usuario) abre un .docx/.odt con las
ecuaciones ya en imagen (SVG o PNG con metadatos), deja elegir una, editarla y
sustituirla **sobre el original**. Lo decidió el usuario en diciembre de 2026, junto
con que de momento solo funcione en Chrome y Edge (File System Access API).

Decisiones:
- Una ecuación se identifica por su posición entre las imágenes del documento
  (w:drawing / draw:frame con imagen). Solo vale para los bytes leídos: tras cada
  cambio se vuelve a listar.
- Al actualizar se crean archivos de imagen nuevos y los viejos se borran solo si
  nadie más los usa: Word guarda una vez las imágenes idénticas, y sobrescribir
  cambiaría las dos ecuaciones iguales.
- Un PNG pegado pasa a ser SVG con PNG de respaldo, como en «Código → SVG».
- Cambios hechos fuera: al volver a la pestaña y cada 4 s mientras se ve, se mira
  `lastModified`; si cambió, se recarga solo y se sigue con la misma ecuación si se
  encuentra (mismo nombre, código y modo, la más cercana), o se abre la lista. Si el
  archivo no se puede leer (Word guardando), se reintenta en la siguiente. Además,
  justo antes de escribir se vuelve a comparar y, si cambió, no se escribe.
- La ecuación se guarda sola mientras se edita (decidido por el usuario: esperaba
  que el cambio contara sin pulsar nada). Tras cada composición correcta que difiere
  del documento, a los 1,2 s; ya no hay botón «Actualizar», la barra dice
  «Guardando… / Guardado / Con errores». No hay cambios pendientes sin guardar: se
  descartó acumularlos porque chocan con la recarga automática (con cambios
  pendientes y el documento cambiado en Word habría que perder unos u otros).
- «Deshacer (n)» agrupa por visita: todos los guardados de una misma ecuación son un
  paso. Antes de deshacer se guarda lo pendiente; después se recarga en el editor la
  versión recuperada (si no, el guardado automático rehacía lo deshecho). Hasta 20
  copias del documento en memoria e IndexedDB. El historial empieza de nuevo al
  abrir o recargar: después de un cambio externo no puede volver más atrás, porque
  borraría lo hecho en Word.
- La lista marca la ecuación que se edita y las ya actualizadas en la sesión.
- Al pasar a otra ecuación o cerrar se guarda al momento lo pendiente. «Tiene
  cambios» se decide comparando el editor con los metadatos de la ecuación en el
  documento (código, modo, tamaño, color, estilo, nombre); si tiene un error y no se
  puede componer, se pregunta si descartar.

Límite conocido: Word para Mac no se entera de cambios en el disco. Si el documento
está abierto en Word y se guarda allí después, borra lo hecho en la app. Hay que
cerrarlo en Word antes de editar (el aviso está en el tooltip).

## Visor del documento (empezado en diciembre de 2026, tras la 0.9.0)

Decisión del usuario: en .docx y .odt la ecuación se elige pulsándola en el
documento, y el visor **sustituye** a la lista. Desde diciembre de 2026 (tras la
0.10.0) el visor, o la lista en otros formatos, está **siempre a la vista** mientras
el documento está abierto (sin botones «Mostrar documento/lista»): al pulsar una
ecuación el cursor va al campo Fuente, y al guardar solo se cambia la imagen de esa
ecuación en el visor (`drawn` en la sesión: el documento se redibuja entero solo
cuando se vuelve a leer el archivo). Motivo: en documentos largos, redibujar tarda. La lista se queda para los formatos
sin visor (.pptx, etc.) y como respaldo si el documento no se puede pintar.

- .docx: `docx-preview` (versión fijada 0.4.1, cargada bajo demanda en su propio
  chunk). `tagDocxForViewer` (docEdit.js) da a cada `w:drawing` una relación propia
  `mdxv<posición>`; docx-preview conserva ese id en `src`, y `docViewer.js` marca la
  imagen con la clase `mdx-eq-<posición>`. Así cuadra con la posición de docEdit
  aunque dos ecuaciones compartan imagen o el visor se salte un dibujo. Solo se pinta
  el cuerpo (sin cabeceras, notas ni comentarios).
- .odt: lo pintamos nosotros (`odtViewer.js`): párrafos, títulos, listas, tablas,
  estilos de texto comunes e imágenes, sin objetos flotantes en su sitio. La posición de cada imagen sale de `odtFrames`
  (docEdit.js), la misma lista que usa la edición.
- Páginas (el usuario recuerda en qué página estaba la ecuación, así que deben
  coincidir con las de Word o Writer):
  - .docx: las marcas que Word deja al guardar (`w:lastRenderedPageBreak`), sin
    contar la que sigue a un salto manual (daría una página en blanco).
  - .odt: las marcas de Writer (`text:soft-page-break`) y los saltos manuales de
    los estilos. Sin marcas de Writer se corta por la altura de la página, medida
    en pantalla; con interlineado 1,15 sale casi igual que en LibreOffice.
  - Bajo cada página va su número.
- Formatos con visor: `VIEWER_KINDS` en DocEditBar.jsx.

## Crear y borrar ecuaciones (diciembre de 2026, tras la 1.3.2)

Pedido por el usuario: desde el visor, además de cambiar, crear y borrar.
- Crear: «Nueva ecuación» → el visor pasa a modo colocar; se pulsa un párrafo y la
  ecuación va en un **párrafo nuevo** antes o después (por la mitad en que se pulse).
  Se inserta la ecuación del editor, como display y sin nombre, y queda elegida. El
  párrafo copia el formato de la ecuación sola más cercana (sin sectPr ni numPr), o
  centrado. Insertar dentro de una línea de texto queda para más adelante.
- Los párrafos se identifican por posición (`docxParagraphs` / `odtParagraphs`, sin
  cuadros de texto, notas ni comentarios); el visor los marca con `mdx-p-<n>` (en
  .docx, por un marcador `mdxp<n>` que pone `tagDocxForViewer`).
- Borrar: la ecuación elegida, y su párrafo si estaba sola (salvo que sea el único
  de su sitio o lleve el final de sección). Sin confirmación: se deshace.
- Crear y borrar son un paso propio de deshacer (`moved`), corrigen las posiciones
  de `modified` y repintan el visor entero. Cada paso guarda también la ecuación
  elegida (`index`), que se recupera al deshacer.

**How to apply:** código en `src/utils/docEdit.js` (puro, con tests en
`docEdit.test.js`) y `src/hooks/useDocSession.js` (permisos, escritura, IndexedDB); visor en
`src/components/DocViewer.jsx` y `src/utils/docViewer.js`.
