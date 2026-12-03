---
name: doc-edicion
description: Edición de una ecuación dentro de un .docx/.odt guardando sobre el original; decisiones y límites (Word abierto, imágenes compartidas, recarga por la fuente)
metadata:
  type: project
---

Desde la 0.9: «Editar ecuaciones de un documento» abre un .docx/.odt con las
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


**How to apply:** código en `src/utils/docEdit.js` (puro, con tests en
`docEdit.test.js`) y `src/hooks/useDocSession.js` (permisos, escritura, IndexedDB).
