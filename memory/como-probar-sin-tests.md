---
name: como-probar-sin-tests
description: Qué cubren los tests de Vitest y cómo probar a mano el renderizado con MathJax, que no corre en jsdom
metadata:
  type: project
---

Desde el 2026-12-02 hay tests con **Vitest + jsdom** (`npm test`, y el despliegue no
publica si fallan): `src/utils/*.test.js`.

**Conversión de documentos (sin navegador).** `convertDocx`/`convertOdt` reciben
`render` inyectado, así que `documents.test.js` usa un renderizador falso que
devuelve un SVG con el id `lxs2-` y falla con las llaves desparejadas, y
`outputType: 'nodebuffer'`. Hace el ciclo completo ida→vuelta sobre los documentos
de `ejemplos/` y compara el texto carácter a carácter. Trampas: a JSZip hay que
pasarle el Buffer, no un Blob; y jsdom serializa dos veces el `xmlns` que
`buildExportSvg` pone con `setAttribute` (Chrome no), así que los tests quitan el
repetido antes de leer el SVG.

**Renderizado con MathJax (hace falta navegador de verdad).** jsdom NO sirve: la
carga dinámica de fuentes deja el `tex2svgPromise` sin resolver para siempre. Lo
que funciona es `npx vite --port …` sirviendo una página suelta en la raíz que
importe `/src/utils/mathRender.js` como módulo, y abrirla con

    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      --headless --disable-gpu --virtual-time-budget=90000 --dump-dom URL

volcando los resultados en un `<pre>` que se lee del DOM. Ojo: `startup.js` va con
`async`, así que hay que esperar a que exista `MathJax.startup.promise` antes de
hacerle `await` (si no, `await undefined` resuelve al instante y parece que
MathJax no tiene métodos). Y el rasterizado a PNG es lento: para barridos de
muchas ecuaciones, comprobar solo lo que interesa sin pasar por `svgToPngBlob`.

Ver [[doc-batch-conversion]].
