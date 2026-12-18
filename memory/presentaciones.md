---
name: presentaciones
description: Edición de ecuaciones en presentaciones (.pptx y .odp) con visor propio; decisiones del usuario de diciembre de 2026
metadata:
  type: project
---

Pedido por el usuario en diciembre de 2026, tras crear y borrar ecuaciones en .docx
y .odt ([[doc-edicion]]): un visor con las mismas características (elegir, cambiar,
crear y borrar ecuaciones) para PowerPoint (.pptx) y presentaciones de Impress (.odp).

Decisiones del usuario:
- **Visor propio** para las dos, como el de .odt: fondo, cuadros de texto, imágenes y
  posiciones heredadas del diseño. Se descartaron pptx-preview y
  @aiden0z/pptx-renderer: cuesta casar cada imagen con su ecuación, pesan más y para
  .odp habría que hacer otro visor igualmente.
- **Ecuación nueva centrada donde se pulse** en la diapositiva, como imagen flotante
  (no solo elegir la diapositiva y ponerla en el centro).

**Why:** en una presentación no hay imagen en línea dentro de un párrafo: todo va
en coordenadas, así que pulsar un punto da directamente dónde ponerla.

Hecho en diciembre de 2026 (sin publicar todavía):
- `src/utils/presEdit.js`: listar, cambiar, crear y borrar (docEdit.js reparte por
  tipo). En .pptx una imagen se borra solo si ningún .rels del paquete la usa.
  Al cambiar una ecuación, su esquina superior izquierda se queda donde está.
- `src/utils/presViewer.js`: visor de .pptx (herencia de diseño y patrón: posición
  de los marcadores, estilos de texto por nivel, colores del tema, fondo, grupos,
  líneas y tablas sencillas) y de .odp (con los estilos de odtViewer.js). Las
  diapositivas se pintan a su tamaño y se escalan con `zoom` (`fitSlides`).
- Ejemplos del usuario: `ejemplos/Ejemplo de powerpoint.pptx` (hecho en
  PowerPoint) y `ejemplos/Ejemplo de libreoffice impress.odp` (hecho en Impress
  desde cero, plantilla «Blue Curve»). El usuario los cambia al probar (ya traen
  una ecuación): los tests cuentan las que hay y comprueban solo las que añaden.
- El diálogo de abrir para editar va **sin filtro de tipos**: con filtro, macOS
  dejaba en gris el archivo recién guardado por la app (Chrome lo escribe como un
  archivo nuevo y macOS tarda en catalogarlo) y había que pulsar varias veces. La
  extensión se comprueba después (`docKind`). El usuario confirmó que ya no sale
  en gris (diciembre de 2026).
- Ahora se abre cualquier archivo, aunque no tenga ecuaciones (petición del
  usuario: hay que poder crear la primera).

**How to apply:** una ecuación se identifica por su posición entre las imágenes de
todas las diapositivas, en el orden de la presentación, como en .docx/.odt.
