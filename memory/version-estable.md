---
name: version-estable
description: Plan acordado en diciembre de 2026 para la 1.0 estable: qué entra (sin conexión, navegador de ecuaciones, numeración, errores traducidos…) y qué queda para después
metadata:
  type: project
---

Plan acordado con el usuario el 4 de diciembre de 2026 para una versión estable
(la 1.0) que dure un tiempo sin cambios. Prioridad: que lo que hay no falle, no
funciones nuevas.

Entra en la 1.0:
1. Sin conexión de verdad: MathJax servido desde la propia web y guardado por el
   service worker (`build/mathjax.js`). **Hecho.**
2. Navegador de ecuaciones para documentos largos: el usuario lo considera
   fundamental, así que entra aunque sea función nueva (diseño en [[ideas-futuras]]:
   solo lleva a la ecuación, no la elige). **Hecho** (`EquationNavigator.jsx`).
   También hechos, a petición del usuario: visor siempre a la vista y disposición
   horizontal/vertical (botón en la cabecera).
3. Decidir la numeración de las fórmulas que fallan en la conversión
   ([[doc-batch-conversion]]).
4. Traducir los mensajes de error escritos a mano.
5. Actualizar dependencias; dividir el bundle; cambiar de fuente sin recargar.
6. El usuario prueba con sus documentos reales mientras tanto.

Después de la 1.0: .pptx/.odp, macros, historial, ecuaciones nativas de Word.

**Why:** el usuario quiere una versión estable "por un tiempo".
**How to apply:** no meter funciones nuevas fuera de esta lista antes de la 1.0;
si surge una, proponerla para después.
