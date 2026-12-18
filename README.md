# MathEditor

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24825163.svg)](https://doi.org/10.5281/zenodo.24825163)
[![Licencia MIT](https://img.shields.io/badge/licencia-MIT-blue.svg)](LICENSE)

**Ecuaciones editables para Word y LibreOffice, desde el navegador.**

Se escribe la fórmula en LaTeX o AsciiMath (o se dibuja a mano) y se pega en Word,
LibreOffice, PowerPoint o Keynote como imagen vectorial. La imagen guarda dentro su
código, así que meses después se puede abrir el documento y seguir editando la
ecuación. No hay que instalar nada, funciona sin conexión y es gratuito y libre.

**Úsalo en <https://matheditor.jfcoronel.org>**

![Editor de ecuaciones de MathEditor: vista previa a la izquierda y código LaTeX a la derecha](docs/img/editor.png)

> *English:* MathEditor is a free, open-source, browser-based equation editor. Type
> LaTeX or AsciiMath (or draw by hand), then paste the equation into Word,
> LibreOffice, PowerPoint or Keynote as a vector image that keeps its source code
> inside, so it stays editable. It can also convert every `$$…$$` in a .docx/.odt
> into images and back, and edit equations inside a document directly. Works
> offline; the interface is available in English.

## Por qué

Los editores de ecuaciones de Word y LibreOffice no se entienden entre sí, MathType es
de pago y las imágenes de fórmulas que se pegan en un documento se quedan como están:
para cambiar una coma hay que volver a escribirla entera. MathEditor resuelve eso:

- **La ecuación sigue siendo editable.** El código va dentro de la propia imagen (SVG o
  PNG) y sobrevive a abrir y guardar en Word o LibreOffice.
- **Sirve para cualquier programa**, en Windows, macOS o Linux: es una imagen.
- **Documentos enteros de una vez.** Se escribe el texto con `$$…$$` y se convierte
  todo en imágenes numeradas, o al revés.
- **Nada sale del ordenador.** Todo se procesa en el navegador; los documentos no se
  suben a ningún servidor.

## Qué hace

- **Editor con vista previa en vivo** (CodeMirror + MathJax 4), autocompletado de
  comandos, ejemplos, once fuentes matemáticas, tamaño en puntos, color y estilo
  (bloque o en línea).
- **Exporta y copia** en SVG (Pages, LibreOffice), PNG (Word, LibreOffice) o MathML
  (Word la convierte en ecuación nativa). Por qué hacen falta dos formatos de imagen:
  [memory/portapapeles-pegado.md](memory/portapapeles-pegado.md).
- **Recupera ecuaciones**: soltando un `.svg`, un `.png` o un documento (`.docx`,
  `.odt`, `.pptx`, `.odp`…) se extraen sus ecuaciones y se cargan en el editor.
- **Convierte documentos enteros** (`.docx` y `.odt`): cada `$$…$$` (LaTeX) y
  `$$$…$$$` (AsciiMath) pasa a ser su imagen, numerada, en el mismo sitio; y las
  imágenes vuelven a ser código. El resultado se guarda junto al original como
  `*_svg` o `*_code`.
- **Edita ecuaciones dentro de un documento o una presentación** (`.docx`, `.odt`,
  `.pptx` y `.odp`): se abre el archivo, se pulsa la ecuación en sus páginas o
  diapositivas, se edita y se guarda sola en el archivo. También se crean ecuaciones
  nuevas (en un párrafo propio, o en el punto pulsado de la diapositiva) y se
  borran. Con navegador de ecuaciones, deshacer paso a paso
  y recarga automática si el documento cambia en Word.
- **Escritura a mano**: se dibuja la ecuación y Gemini la convierte en código, con la
  API key de Gemini del propio usuario (se guarda solo en su navegador).
- **Funciona sin conexión** y se puede instalar como aplicación (PWA).
- Interfaz en español e inglés, tema claro y oscuro, disposición horizontal o
  vertical.

![Edición de las ecuaciones de un .docx: el documento con sus páginas y el navegador de ecuaciones](docs/img/documento.png)

<details>
<summary>Tema oscuro</summary>

![MathEditor con el tema oscuro](docs/img/editor-oscuro.png)

</details>

## Cómo se usa

**Una ecuación suelta.** Se escribe el código, se pulsa *Copiar* y se pega en el
documento: *PNG* para Word, *SVG* para LibreOffice, Pages o Keynote. Para cambiarla
más tarde, se suelta el documento (o la imagen guardada) en la zona de soltar y la
ecuación vuelve al editor.

**Un documento con muchas fórmulas.** Se escribe en Word o Writer con `$$x^2$$` donde
vaya cada fórmula y se pulsa *Código → SVG*. Para seguir trabajando con el código se
usa *SVG, PNG → código*.

**Retocar las ecuaciones de un documento o una presentación.** *Abrir documento o
presentación*, se pulsa la ecuación en la vista del archivo y se edita: el archivo se
actualiza mientras se escribe. Con *Nueva ecuación* se añade una y con *Borrar* se
quita la elegida.

## Navegadores

Está pensado para cualquier navegador actual y se prueba sobre todo en Chrome. Dos
funciones necesitan la File System Access API, que hoy solo tienen Chrome y Edge:

- Editar ecuaciones dentro de un documento.
- Guardar el documento convertido en la carpeta del original (en los demás se
  descarga con el mismo nombre).

## Línea de comandos (y asistentes de IA)

Lo que la web hace con los documentos también se puede hacer desde el terminal, sin
navegador: con el mismo MathJax y el mismo formato, así que los documentos resultantes
se siguen editando en la web. Está pensado también para que lo use una IA (Claude
Code, por ejemplo): con `--json` todo sale como JSON, y cada fórmula que falla trae el
mensaje de error real de MathJax.

Está publicado en npm como
[`@jfcoronel/matheditor`](https://www.npmjs.com/package/@jfcoronel/matheditor), así que no
hace falta descargar este repositorio:

```sh
npx @jfcoronel/matheditor convert informe.docx                 # o: npm install -g @jfcoronel/matheditor
claude mcp add matheditor -- npx -y @jfcoronel/matheditor mcp  # el servidor MCP en Claude Code
```

Desde el repositorio se usa igual con `node cli/matheditor.js`:

```sh
npm install                                    # una vez, en este repositorio
node cli/matheditor.js convert informe.docx    # $$…$$ → imágenes: informe_svg.docx
node cli/matheditor.js list informe_svg.docx   # posición, nombre y código de cada una
node cli/matheditor.js set informe_svg.docx --eq 3 --latex '\int_0^1 f(x)\,dx'
node cli/matheditor.js revert informe_svg.docx # imágenes → $$…$$: informe_code.docx
node cli/matheditor.js render --latex 'E=mc^2' -o eq.svg   # o eq.png; sin -o, solo comprueba
node cli/matheditor.js --help                  # todas las opciones (--font, --size, --name…)
```

Con `npm link` queda instalado como `matheditor` en todo el sistema. Funciona con
`.docx` y `.odt`; `list` y `set`, también con presentaciones (`.pptx` y `.odp`). Códigos de salida: `0` bien, `1` error de uso o de archivo, `2`
alguna fórmula no se ha podido convertir (el documento se guarda igual, con la
fórmula como texto y un comentario con el error).

**Cómo trabaja una IA con él:**

1. Escribe el documento con cualquier herramienta, con cada fórmula como `$$…$$`
   (LaTeX) o `$$$…$$$` (AsciiMath) en su sitio. Si no hay texto delante en su párrafo
   sale como ecuación de bloque (detrás puede llevar su número, `(3)`); si lo hay,
   en línea con el texto.
2. Ejecuta `convert --json`. Si sale con código 2, mira `failures` (cada una con su
   `code` y su `error`), corrige esas fórmulas en el documento original y vuelve a
   convertir. Para comprobar una fórmula antes, `render --latex '…' --json`.
3. Para cambiar después una ecuación concreta: `list --json` para ver su posición y
   `set --eq N --latex '…'`. Lo que no se indica (nombre, tamaño, fuente, estilo) se
   conserva.

### Servidor MCP

Para asistentes que admiten herramientas MCP (Claude Desktop, Claude Code y otros), las
mismas órdenes están como herramientas: `convert_document`, `list_equations`,
`set_equation`, `revert_document` y `render_equation`, que además devuelve la imagen de
la ecuación para que el asistente la vea. El servidor lleva sus propias instrucciones
de uso, así que el asistente sabe cómo trabajar con él sin más explicaciones.

En **Claude Code**:

```sh
claude mcp add matheditor -e MATHEDITOR_LANG=es -- node /ruta/a/matheditor/cli/mcp.js
```

En **Claude Desktop**, en *Ajustes → Desarrollador → Editar configuración*
(`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "matheditor": {
      "command": "node",
      "args": ["/ruta/a/matheditor/cli/mcp.js"],
      "env": { "MATHEDITOR_LANG": "es" }
    }
  }
}
```

Si Claude Desktop no encuentra `node`, se pone su ruta completa (la que da
`which node`). `MATHEDITOR_LANG` elige el idioma de los mensajes (`es` o `en`). Con
las rutas de los documentos, mejor absolutas.

El paquete de npm se genera con `npm run build:npm` ([npm/build.js](npm/build.js)): junta el
código de `cli/` y `src/utils` en `npm/dist/` y copia la versión y las dependencias de este
`package.json`. Lleva MathJax con la fuente por defecto; las otras diez son opcionales. Para
publicarlo, desde `npm/`: `npm publish --access public`.

El código está en [cli/](cli/): [commands.js](cli/commands.js) tiene las órdenes,
que usan tanto [matheditor.js](cli/matheditor.js) (terminal) como [mcp.js](cli/mcp.js)
(servidor MCP); [render.js](cli/render.js) pone en Node lo que en la web hace el
navegador (MathJax, jsdom para el DOM y resvg para el PNG) y usa los mismos módulos de
documentos que la web.

## Historial de cambios, cita y licencia

Las novedades de cada versión están en [CHANGELOG.md](CHANGELOG.md), enlazado también
desde el número de versión del pie.

Para citarlo: Coronel Toro, J. F. *MathEditor* [software].
<https://doi.org/10.5281/zenodo.24825163>. El DOI lleva siempre a la última versión;
GitHub ofrece la cita en APA y BibTeX en «Cite this repository» ([CITATION.cff](CITATION.cff)).

MathEditor es software libre con [licencia MIT](LICENSE). Usa, entre otras,
[MathJax](https://www.mathjax.org/) y [docx-preview](https://github.com/VolodymyrBaydalka/docxjs)
(Apache 2.0), [CodeMirror](https://codemirror.net/), [JSZip](https://stuk.github.io/jszip/)
y [Tabler Icons](https://tabler.io/icons) (MIT).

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
docs/img/                 capturas del README
cli/                      línea de comandos y servidor MCP (commands.js, matheditor.js, mcp.js, render.js)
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
