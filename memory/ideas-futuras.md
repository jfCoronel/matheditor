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

## Lo que queda de la lista de mejoras (diciembre de 2026)

Hechas en las versiones 0.8.0 y 0.8.1: dependencias del CDN, limpieza y README,
tests, copiar al portapapeles y opciones de exportación. Pendientes, por orden de
impacto:

- PWA sin conexión de verdad: guardar MathJax y sus fuentes en la caché.
- Conversión de .pptx y .odp, no solo de .docx y .odt.
- Macros `\newcommand` que se guarden entre sesiones.
- Historial de ecuaciones.
- Dividir el bundle (code-splitting).
- Cambiar de fuente sin recargar la página.
- Traducir los mensajes de error que están escritos a mano en el código.
- Accesibilidad.
- Actualizar dependencias.
- Detalles pequeños de la interfaz.

Pendiente de decidir: en la conversión de documentos, las fórmulas que fallan
también consumen número, y [[doc-batch-conversion]] dice que solo las que se
convierten. Hay que cambiar el código o la nota.
