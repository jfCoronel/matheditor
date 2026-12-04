import { AppError } from './appError.js';
export function escapeXml(str) {
  return str
    .replace(/&/g,  '&amp;')
    .replace(/</g,  '&lt;')
    .replace(/>/g,  '&gt;')
    .replace(/"/g,  '&quot;')
    .replace(/'/g,  '&apos;');
}

export function unescapeXml(str) {
  return str
    .replace(/&amp;/g,  '&')
    .replace(/&lt;/g,   '<')
    .replace(/&gt;/g,   '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

// Encodes all recoverable metadata into a URL-safe base64 id that survives
// Word/PowerPoint SVG processing (they strip <metadata> but keep root attributes).
// Format: lxs2-{base64url(JSON)}
// JSON keys: f=formula, m=mode, s=fontSize, ff=fontFamily, n=name, fn=fileName,
//            c=color (only when not black), d=0 (only when inline; display is the default)
function toB64url(str) {
  const bytes = new TextEncoder().encode(str);
  const b64   = btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const DEFAULT_COLOR = '#000000';

function encodeMetadataId(formula, mode, fontSize, fontFamily, name, color, display) {
  const meta = { f: formula, m: mode, s: fontSize };
  if (fontFamily) meta.ff = fontFamily;
  if (name)       meta.n  = name;
  if (color !== DEFAULT_COLOR) meta.c = color;
  if (!display)   meta.d  = 0;
  return 'lxs2-' + toB64url(JSON.stringify(meta));
}

// Legacy export kept for external compat — new code uses encodeMetadataId.
export function encodeLatexId(formula, mode = 'tex') {
  const b64url = toB64url(formula);
  return (mode === 'asciimath' ? 'lxs-asc-' : 'lxs-tex-') + b64url;
}

// MathJax SVG viewBox units: 1 unit = 1/1000 em.
// Given a desired font size in pt, we can convert viewBox dimensions to pt:
//   width_pt  = viewBox_width  / 1000 * fontSize_pt
//   height_pt = viewBox_height / 1000 * fontSize_pt
function applyPtDimensions(svgEl, fontSize) {
  const vb = svgEl.getAttribute('viewBox');
  if (!vb) return;
  const parts = vb.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some(isNaN)) return;
  const [, , vbW, vbH] = parts;
  svgEl.setAttribute('width',  `${(vbW / 1000 * fontSize).toFixed(3)}pt`);
  svgEl.setAttribute('height', `${(vbH / 1000 * fontSize).toFixed(3)}pt`);
}

// `color` is a #rrggbb hex; `display` false means the equation was typeset inline
// (text style), which has to be remembered so reopening it gives the same image.
export function buildExportSvg(svgEl, formula, fontSize = 12, mode = 'tex', fontFamily = '', name = '',
                               { color = DEFAULT_COLOR, display = true } = {}) {
  const ns    = 'http://www.w3.org/2000/svg';
  const clone = svgEl.cloneNode(true);

  applyPtDimensions(clone, fontSize);

  clone.setAttribute('xmlns',       ns);
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  // lxs2- id encodes all metadata in JSON/base64url — survives Word's <metadata> stripping
  clone.setAttribute('id', encodeMetadataId(formula, mode, fontSize, fontFamily, name, color, display));

  // <metadata> for LibreOffice, Inkscape and other SVG-aware tools
  const fontFamilyAttr = fontFamily ? ` font-family="${escapeXml(fontFamily)}"` : '';
  const nameAttr       = name       ? ` name="${escapeXml(name)}"`               : '';
  const colorAttr      = color !== DEFAULT_COLOR ? ` color="${escapeXml(color)}"`   : '';
  const displayAttr    = display    ? ''                                           : ' display="inline"';
  const meta = document.createElementNS(ns, 'metadata');
  meta.innerHTML =
    `<latex-source xmlns="https://schemas.latexeditor.app/1.0" mode="${mode}" font-size="${fontSize}"${fontFamilyAttr}${nameAttr}${colorAttr}${displayAttr}>` +
    escapeXml(formula) +
    '</latex-source>';
  clone.insertBefore(meta, clone.firstChild);

  // Word/PowerPoint don't inherit a CSS color context, so currentColor resolves
  // to white/undefined. Replace it with an explicit colour before exporting.
  const fill = color === DEFAULT_COLOR ? 'black' : color;
  return new XMLSerializer().serializeToString(clone).replace(/currentColor/g, fill);
}

// Injects the final filename into both <latex-source> and the lxs2- id.
// Called at download time once the user has confirmed the filename.
export function injectFilenameInSvg(svgString, filename) {
  const escaped = escapeXml(filename);

  // Update <metadata> attribute (for non-Word tools)
  const withMeta = svgString.replace(
    /(<(?:[\w]+:)?latex-source\b[^>]*)>/,
    (_, open) => `${open} file-name="${escaped}">`
  );

  // Update lxs2- id attribute (survives Word's <metadata> stripping)
  return withMeta.replace(
    /(\bid=")lxs2-([^"]+)(")/,
    (full, pre, b64url, post) => {
      try {
        const b64    = b64url.replace(/-/g, '+').replace(/_/g, '/');
        const padded = b64 + '=='.slice(0, (4 - b64.length % 4) % 4);
        const bytes  = Uint8Array.from(atob(padded), c => c.charCodeAt(0));
        const meta   = JSON.parse(new TextDecoder().decode(bytes));
        meta.fn = filename;
        return `${pre}lxs2-${toB64url(JSON.stringify(meta))}${post}`;
      } catch {
        return full;
      }
    }
  );
}

export { applyPtDimensions };

export async function svgToPngBlob(svgString, scale = 3) {
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = new Image();
    img.src = url;
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });

    const canvas = document.createElement('canvas');
    canvas.width  = img.naturalWidth  * scale;
    canvas.height = img.naturalHeight * scale;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);

    return await new Promise((res, rej) =>
      canvas.toBlob(b => (b ? res(b) : rej(new AppError('png-failed'))), 'image/png')
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (const b of bytes) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  }
  return (c ^ 0xFFFFFFFF) >>> 0;
}

// Inserts a chunk right after IHDR, where both tEXt and pHYs are allowed.
async function insertPngChunk(pngBlob, typeName, data) {
  const type   = new TextEncoder().encode(typeName);
  const crcSrc = new Uint8Array(4 + data.length);
  crcSrc.set(type);
  crcSrc.set(data, 4);

  const chunk = new Uint8Array(12 + data.length);
  const dv    = new DataView(chunk.buffer);
  dv.setUint32(0, data.length, false);
  chunk.set(type, 4);
  chunk.set(data, 8);
  dv.setUint32(8 + data.length, crc32(crcSrc), false);

  // PNG signature (8 B) + IHDR chunk (4+4+13+4 = 25 B) = 33 B; insert right after
  const orig = new Uint8Array(await pngBlob.arrayBuffer());
  const out  = new Uint8Array(orig.length + chunk.length);
  out.set(orig.slice(0, 33));
  out.set(chunk, 33);
  out.set(orig.slice(33), 33 + chunk.length);

  return new Blob([out], { type: 'image/png' });
}

// Injects a PNG tEXt chunk: keyword, a zero byte and the text. The text goes as
// UTF-8 (strictly tEXt is Latin-1, but readers of ours and others cope).
async function addPngText(pngBlob, keyword, text) {
  const enc  = new TextEncoder();
  const key  = enc.encode(keyword);
  const val  = enc.encode(text);

  const data = new Uint8Array(key.length + 1 + val.length);
  data.set(key);
  data[key.length] = 0;
  data.set(val, key.length + 1);
  return insertPngChunk(pngBlob, 'tEXt', data);
}

// The LaTeX source in plain sight, for other tools.
export function addPngLatexMetadata(pngBlob, latex) {
  return addPngText(pngBlob, 'LaTeX', latex);
}

// The full metadata (mode, size, font, name, colour…), as the same lxs2-… string
// the exported SVG carries in its root id, under the keyword 'lxs2'. It is plain
// ASCII, so tEXt holds it without question. This is what lets the editor reopen a PNG.
export function addPngMetadataId(pngBlob, svgString) {
  const id = /<svg\b[^>]*?\sid="(lxs2-[\w-]+)"/.exec(svgString)?.[1];
  return id ? addPngText(pngBlob, 'lxs2', id) : pngBlob;
}

// Declares the resolution in a pHYs chunk. svgToPngBlob renders at `scale` times
// the CSS size (96 dpi), so without this a pasted image lands in Word, Pages or
// Keynote at `scale` times its real size.
export async function addPngDpi(pngBlob, dpi) {
  const ppm  = Math.round(dpi / 0.0254);         // pHYs counts pixels per metre
  const data = new Uint8Array(9);
  const dv   = new DataView(data.buffer);
  dv.setUint32(0, ppm, false);
  dv.setUint32(4, ppm, false);
  data[8] = 1;                                    // unit: metre
  return insertPngChunk(pngBlob, 'pHYs', data);
}

// PNG of an exported SVG: rendered at `scale` times its size, with the resolution
// declared so it lands at its real size in points, and the source code and the
// metadata of the SVG inside so the editor can reopen it.
// `raster(svgString, scale)` draws the PNG: a canvas in the browser, resvg in Node.
export async function equationPng(svgString, source, scale = 3, raster = svgToPngBlob) {
  const png = await addPngDpi(await raster(svgString, scale), 96 * scale);
  return addPngMetadataId(await addPngLatexMetadata(png, source), svgString);
}

// SVG for pasting through HTML, which is what Pages and LibreOffice read:
//   - Each <use> is replaced by a copy of the glyph it points at, with its fill
//     explicit. MathJax draws every glyph once in <defs> and reuses it, and the
//     colour arrives by inheritance through the <use>; not every importer follows
//     that.
//   - width/height go without units, holding the size in points: Pages reads the
//     bare number as points but turns '99pt' into 132 px and then reads THAT as
//     points, pasting it a third too big.
export function svgForPasting(svgString) {
  const SVG = 'http://www.w3.org/2000/svg';
  const XL  = 'http://www.w3.org/1999/xlink';
  const doc  = new DOMParser().parseFromString(svgString, 'image/svg+xml');
  const root = doc.documentElement;

  const glyphs = new Map(Array.from(doc.getElementsByTagNameNS(SVG, 'path'))
    .filter(p => p.id && p.parentNode?.localName === 'defs')
    .map(p => [p.id, p.getAttribute('d')]));

  for (const use of Array.from(doc.getElementsByTagNameNS(SVG, 'use'))) {
    const ref  = (use.getAttributeNS(XL, 'href') || use.getAttribute('href') || '').replace(/^#/, '');
    const path = doc.createElementNS(SVG, 'path');
    path.setAttribute('d', glyphs.get(ref) ?? '');

    let fill = null;
    for (let el = use.parentNode; el && el.nodeType === 1 && !fill; el = el.parentNode) {
      fill = el.getAttribute('fill');
    }
    path.setAttribute('fill', fill || 'black');

    const x = use.getAttribute('x'), y = use.getAttribute('y');
    const transform = [
      (x || y) ? `translate(${x || 0},${y || 0})` : '',
      use.getAttribute('transform') || '',
    ].join(' ').trim();
    if (transform) path.setAttribute('transform', transform);

    use.parentNode.replaceChild(path, use);
  }
  for (const defs of Array.from(doc.getElementsByTagNameNS(SVG, 'defs'))) {
    if (!defs.getElementsByTagName('*').length || Array.from(defs.children).every(c => glyphs.has(c.id))) {
      defs.parentNode.removeChild(defs);
    }
  }

  for (const dim of ['width', 'height']) {
    const pt = /^([\d.]+)pt$/.exec(root.getAttribute(dim) || '');
    if (pt) root.setAttribute(dim, pt[1]);
  }
  return new XMLSerializer().serializeToString(doc);
}
