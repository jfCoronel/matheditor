---
name: portapapeles-pegado
description: Por qué hay dos botones de copiar (SVG y PNG) y cómo lee cada aplicación la imagen pegada desde el navegador
metadata:
  type: project
---

Probado a mano por el usuario en diciembre de 2026 (Chrome en macOS, con Word,
Pages y LibreOffice), con una docena de variantes de lo que se deja en el
portapapeles. Conclusión: **ningún contenido sirve a la vez a Word y a Pages**, y por
eso hay dos botones: «Copiar SVG» (Pages, LibreOffice) y «Copiar PNG» (Word,
LibreOffice).

- **Nunca `image/png` suelto.** Chrome lo decodifica y lo vuelve a codificar antes
  de dejarlo en el portapapeles del sistema y pierde el bloque pHYs: todas las
  aplicaciones lo leen a 72 ppp y, como va a 3×, lo pegan enorme. Pages y
  LibreOffice lo prefieren a cualquier otra versión, así que su sola presencia
  estropea el pegado. Comprobado leyendo NSPasteboard con un script de Swift.
- **El `image/svg+xml` de Chrome (public.svg-image) no lo lee nadie** de los tres.
- Las dos copias van como **HTML con un `<img>` y la imagen en data: URL**, que sí
  llega intacta. Cómo lee el tamaño cada una:
  - **Word**: el atributo width/height, como px. No pinta SVG dentro de HTML (sale
    en blanco), no hace caso de `<!--[if mso]>` al pegar y no acepta una data: URL
    en VML (`v:imagedata`): muestra una X.
  - **Pages**: el tamaño propio de la imagen, ignorando atributos y style. Un SVG
    con `99pt` lo pega un tercio más grande (lo pasa a 132 px y lo lee como pt); sin
    unidades, `99.481`, lo lee como puntos y sale exacto.
  - **LibreOffice**: el style en pt, con PNG o con SVG.
- El SVG que se pega se prepara con `svgForPasting` (sin `<use>`, color explícito,
  tamaño sin unidades).

- Arrastrar la vista previa como archivo (`dataTransfer.setData('DownloadURL', …)`)
  tampoco sirve (probado en diciembre de 2026): Chrome en macOS lo ofrece como
  promesa de archivo, y Word («No se puede colocar en esta ubicación») y LibreOffice
  no la aceptan. Para un SVG vectorial en Word solo queda descargar el archivo e
  insertarlo o arrastrarlo desde el Finder.

**Why:** cada intento de «un solo botón para todo» costó una ronda de pruebas
manuales; esto evita repetirlas.

**How to apply:** `src/utils/clipboard.js`. Antes de cambiar lo que se copia,
releer esta nota; cualquier cambio hay que probarlo pegando en las tres
aplicaciones, porque no hay forma de comprobarlo automáticamente.
