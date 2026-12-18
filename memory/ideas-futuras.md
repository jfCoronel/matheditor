---
name: ideas-futuras
description: Líneas a explorar más adelante, empezando por importar las ecuaciones nativas de Word; incluye lo que queda de la lista de mejoras de diciembre de 2026
metadata:
  type: project
---

Ideas pendientes, sin compromiso de fecha. Al empezar una, pasarla a su propia nota.

## Importar ecuaciones propias de Word (camino inverso del MathML)

Copiar → MathML ya funciona: Word lo pega como ecuación nativa y editable
(probado en diciembre de 2026). Falta lo contrario: llevar al editor una ecuación
escrita con el editor de ecuaciones de Word.

Cosas que hay que investigar:
- **Desde el portapapeles.** Word tiene en las opciones de ecuación «Copiar MathML
  en el Portapapeles como texto sin formato». Con eso activado, pegar en el editor
  daría MathML, que habría que convertir a LaTeX. Hay que comprobar qué deja Word en
  el portapapeles sin esa opción: probablemente OMML o su formato privado.
- **Desde el .docx.** Las ecuaciones están en `word/document.xml` como `<m:oMath>`
  (OMML). Se podrían listar al soltar el documento, como ya se hace con los SVG y PNG,
  o en la conversión SVG → código, sustituyéndolas por `$$…$$`.
- **Conversión.** Hay dos caminos posibles:
  - OMML → MathML: Microsoft tiene `OMML2MML.XSL`, que viene con Office; hay que
    mirar si su licencia permite usarlo. También hay librerías JS.
  - MathML → LaTeX: hay librerías JS; habría que comprobar su calidad con ecuaciones
    reales.
  Lo que no tenga equivalente exacto en LaTeX (alineaciones, estilos de Word) se
  perderá o se aproximará.

**Why:** cerraría el ciclo con Word: hoy se puede llevar una ecuación a Word como
ecuación editable, pero no traerla de vuelta.

## Visor del documento para elegir la ecuación

**Hecho** para .docx y .odt en la 0.10.0 ([[doc-edicion]]). Queda repintar solo
la ecuación cambiada en lugar de todo el documento.

### Navegador de ecuaciones para documentos largos

**Hecho** (diciembre de 2026): panel a la izquierda del visor; al principio solo en
documentos largos, ahora siempre que haya ecuaciones.

Pedido por el usuario (diciembre de 2026): junto al visor, un panel pequeño que
liste las ecuaciones del documento; al pulsar una, el visor salta hasta ella (y la
resalta). Se parecería al navegador de Word o Writer.
- Los datos ya están: los items de la lista llevan `index`, y en el visor cada
  imagen tiene la clase `mdx-eq-<index>`, así que saltar es un `scrollIntoView`.
- Útil mostrar en cada entrada su página (la del visor) y su nombre o código.
- ~~Mostrarlo solo en documentos largos~~: desde diciembre de 2026 sale siempre que
  haya ecuaciones (con el límite, crear o borrar una lo hacía aparecer y desaparecer;
  el usuario lo vio como un fallo).
- Decidido con el usuario: pulsar en el navegador **solo lleva** a la ecuación
  (y la resalta); para editarla se sigue pulsando en el documento.

Hoy la ecuación a editar se elige en una lista con buscador ([[doc-edicion]]). La
idea es enseñar el documento tal como es y elegir la ecuación pulsándola en él,
viéndola en su contexto.

Por dónde empezar:
- **.docx:** la librería `docx-preview` pinta un .docx como HTML en el navegador,
  con texto, estilos, tablas e imágenes, y con bastante fidelidad, aunque no
  exacta: la paginación y algunos detalles son aproximados. Las imágenes salen en el
  mismo orden que los `w:drawing`, que es justo como `docEdit.js` identifica las
  ecuaciones (por posición), así que pulsar una se traduce directamente en elegirla.
  Habría que comprobar que ese orden coincide siempre: cabeceras, cuadros de texto,
  imágenes flotantes.
- **.odt:** no hay una librería equivalente que esté mantenida. Para navegar bastaría
  con pintar nosotros `content.xml` como HTML sencillo (párrafos, títulos, listas,
  tablas e imágenes), sin buscar fidelidad.
- **Fidelidad total**, con las páginas como en Word: solo con LibreOffice compilado
  para el navegador (WebAssembly). Pesa decenas de MB; no compensa para esto.
- Detalles: resaltar las ecuaciones al pasar el ratón, marcar las ya modificadas,
  y repintar solo la ecuación cambiada al guardar, sin volver a pintar el documento.

**Why:** con documentos largos y muchas ecuaciones, la lista obliga a reconocer la
ecuación por su código o su nombre; en el documento se ve dónde está y qué la rodea.

## Visor para presentaciones (.pptx y .odp)

Siguiente paso pedido por el usuario (diciembre de 2026), después de probar crear y
borrar ecuaciones: un visor con las mismas características (elegir, cambiar, crear y
borrar) para PowerPoint y para las presentaciones de LibreOffice.

## Lo que queda de la lista de mejoras (diciembre de 2026)

Hechas en las versiones 0.8.x: dependencias del CDN, limpieza y README, tests,
copiar al portapapeles y opciones de exportación. En la 0.9.0, la edición de
ecuaciones dentro del documento ([[doc-edicion]]); en la 0.10.0, el visor. Después,
MathJax servido desde la propia web y guardado para funcionar sin conexión
(`build/mathjax.js`). Pendientes, por orden de impacto:

- Conversión de .pptx y .odp, no solo de .docx y .odt.
- Macros `\newcommand` que se guarden entre sesiones.
- Historial de ecuaciones.
- Dividir el bundle (code-splitting).
- Accesibilidad.
- Actualizar dependencias.
- Detalles pequeños de la interfaz.
