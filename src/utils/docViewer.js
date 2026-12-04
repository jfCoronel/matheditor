import { parseAsync, renderDocument } from 'docx-preview';
import { tagDocxForViewer } from './docEdit.js';

// Solo el cuerpo: las ecuaciones que se editan son las de word/document.xml, y
// cabeceras, notas o comentarios solo añadirían imágenes que no son de la lista.
const OPTIONS = {
  className: 'docx',
  inWrapper: true,
  breakPages: true,
  ignoreLastRenderedPageBreak: false,   // las páginas tal como las dejó Word al guardar
  renderHeaders: false,
  renderFooters: false,
  renderFootnotes: false,
  renderEndnotes: false,
  renderComments: false,
  renderChanges: false,
  renderAltChunks: false,
  useBase64URL: true,     // sin URLs blob que haya que liberar en cada repintado
};

// Marca cada imagen del árbol con su posición en el documento ('mdx-eq mdx-eq-<n>')
function markImages(node, seen = new Set()) {
  if (!node || typeof node !== 'object' || seen.has(node)) return;
  seen.add(node);
  const m = typeof node.src === 'string' && /^mdxv(\d+)$/.exec(node.src);
  if (m) node.className = [node.className, `mdx-eq mdx-eq-${m[1]}`].filter(Boolean).join(' ');
  if (Array.isArray(node.children)) for (const c of node.children) markImages(c, seen);
}

/**
 * Pinta un .docx como HTML para el visor. -> los nodos (estilos y páginas); las
 * imágenes llevan la clase 'mdx-eq-<posición>', la misma posición que usa docEdit.
 */
export async function renderDocxForViewer(bytes) {
  const doc = await parseAsync(new Blob([await tagDocxForViewer(bytes)]), OPTIONS);
  markImages(doc.documentPart?.body);
  return renderDocument(doc, OPTIONS);
}
