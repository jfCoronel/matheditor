# MathEditor

Editor de ecuaciones en el navegador: se escribe la fórmula en **LaTeX** o **AsciiMath**
(o se dibuja a mano) y se exporta como **SVG** listo para Word, LibreOffice, PowerPoint o
Keynote. El SVG guarda dentro el código de la ecuación, así que se puede volver a abrir
y editar.

Publicado en <https://matheditor.jfcoronel.org>. Es una PWA: se puede instalar y
funciona sin conexión una vez cargada, MathJax incluido (la fuente por defecto viene
guardada; las demás se guardan al elegirlas con conexión).

Las novedades de cada versión están en [CHANGELOG.md](CHANGELOG.md), enlazado también
desde el número de versión del pie.

## Qué hace

- **Editor con vista previa en vivo** (CodeMirror + MathJax 4), autocompletado de
  comandos, ejemplos, once fuentes matemáticas y tamaño en puntos.
- **Exporta SVG y PNG** con el tamaño real en `pt`, el color y el estilo (bloque o en
  línea) elegidos, y los metadatos para recuperar la fórmula.
- **Copia al portapapeles** para pegar directamente: en SVG vectorial (Pages,
  LibreOffice), en PNG (Word, LibreOffice) o en MathML (Word la convierte en ecuación
  editable). Por qué hacen falta dos botones de imagen:
  [memory/portapapeles-pegado.md](memory/portapapeles-pegado.md).
- **Recupera ecuaciones**: soltando un `.svg`, un `.png` exportado por el editor o un
  documento (`.docx`, `.odt`, `.pptx`, `.odp`…) se extraen sus ecuaciones, en SVG o en
  PNG, y se cargan en el editor.
- **Convierte documentos enteros** (`.docx` y `.odt`): sustituye cada `$$…$$` (LaTeX) y
  `$$$…$$$` (AsciiMath) por su imagen SVG en el mismo sitio, y también al revés: las
  imágenes SVG o PNG del editor (las pegadas con Copiar → PNG, por ejemplo) vuelven a
  ser código.
  El resultado se guarda junto al original como `*_svg` o `*_code`.
- **Edita ecuaciones dentro de un documento** (`.docx` y `.odt`, solo en Chrome y Edge):
  se abre el documento, se elige la ecuación pulsándola en el propio documento (con
  sus páginas, como en Word o Writer), se edita y se guarda en el archivo mientras se
  escribe, sin pasar por el código. Avisa si el documento ha cambiado por
  fuera (y lo recarga solo) y permite deshacer paso a paso.
- **Escritura a mano**: se dibuja la ecuación y Gemini la convierte en código. Usa la
  API key de Gemini del propio usuario, que se guarda solo en su navegador.
- Interfaz en español e inglés, tema claro y oscuro.

## Desarrollo

Hace falta Node 24 (la misma versión que usa el despliegue).

```sh
npm install
npm run dev       # servidor de desarrollo en http://localhost:5173
npm run build     # compila a dist/
npm run preview   # sirve dist/ para probar la versión compilada
npm test          # tests (Vitest + jsdom); npm run test:watch para dejarlos corriendo
```

Los tests cubren la detección de fórmulas, los metadatos del SVG y la conversión
completa de los documentos de `ejemplos/` en los dos sentidos, con un render falso en
lugar de MathJax. El despliegue no publica si fallan. El renderizado con MathJax no se
puede probar en jsdom: ver [memory/como-probar-sin-tests.md](memory/como-probar-sin-tests.md).

MathJax y sus fuentes se sirven desde la propia web, no desde un CDN: salen de los
paquetes de npm (`mathjax` y `@mathjax/*`, versiones fijadas) y los copia al build
[build/mathjax.js](build/mathjax.js), que también decide qué se guarda al instalar la
app para que funcione sin conexión. El resto va en el bundle, en trozos: React y
CodeMirror aparte ([vite.config.js](vite.config.js)), y lo que no hace falta al
arrancar (escritura a mano, conversión y edición de documentos, visores) se carga con
`import()` la primera vez que se usa.

### Despliegue

Cada push a `main` compila y publica en GitHub Pages
([.github/workflows/deploy.yml](.github/workflows/deploy.yml)). El dominio está en
`public/CNAME`. La versión que aparece en el pie sale de `package.json`; al publicar
una versión nueva, se añade su entrada a [CHANGELOG.md](CHANGELOG.md).

## Estructura

```
src/
  App.jsx                 estado principal: render, descarga y carga de SVG
  components/             interfaz (editor, vista previa, conversor, escritura a mano…)
  utils/
    svgUtils.js           SVG exportable, metadatos y PNG de respaldo
    svgLoader.js          lectura de los metadatos al abrir un SVG
    mathRender.js         render de una ecuación para la conversión de documentos
    docxMath.js           detección de $$…$$ y numeración (funciones puras)
    docxInject.js / docxRevert.js   conversión de .docx en los dos sentidos
    odtInject.js  / odtRevert.js    conversión de .odt en los dos sentidos
    docFile.js            abrir y guardar junto al original (File System Access API)
    docEdit.js            listar y sustituir una ecuación dentro de un .docx o .odt
    docViewer.js / odtViewer.js     visor del documento (.docx con docx-preview, .odt propio)
    handwriting.js        llamada a Gemini para la escritura a mano
  i18n/                   textos en español e inglés
  data/                   ejemplos y autocompletado
ejemplos/                 documentos de prueba para la conversión
memory/                   notas de diseño y decisiones tomadas
```

## Formato de los metadatos del SVG

Cada SVG exportado lleva el código de la ecuación de dos formas, porque Word elimina el
bloque `<metadata>` pero conserva el `id` del elemento raíz:

- **`id="lxs2-…"`** en el `<svg>`: `lxs2-` seguido de un JSON codificado en base64url,
  con las claves `f` (fórmula), `m` (modo: `tex` o `asciimath`), `s` (tamaño en pt),
  `ff` (fuente), `n` (nombre de la ecuación), `fn` (nombre del archivo), `c` (color, solo
  si no es negro) y `d: 0` (solo si está compuesta en línea).
- **`<metadata><latex-source …>`**: lo mismo en XML legible, para LibreOffice, Inkscape
  y otras herramientas que sí lo respetan.

Al abrir un SVG se lee primero `<metadata>` y, si no está, el `id`. Cualquier campo
nuevo tiene que ir en los dos sitios.

Los PNG llevan la misma cadena `lxs2-…` en un bloque `tEXt` con la clave `lxs2`, y
además el código a la vista en otro con la clave `LaTeX`. Más detalles en
[memory/word-svg-metadata.md](memory/word-svg-metadata.md).
