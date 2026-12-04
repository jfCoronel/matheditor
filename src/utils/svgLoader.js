import { unescapeXml } from './svgUtils.js';

function fromB64url(b64url) {
  const b64    = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '=='.slice(0, (4 - b64.length % 4) % 4);
  return Uint8Array.from(atob(padded), c => c.charCodeAt(0));
}

function decodeLatexId(id) {
  // New format: lxs2-{base64url(JSON)} — carries formula, mode, fontSize, fontFamily, fileName, name
  if (id.startsWith('lxs2-')) {
    const { f, m, s, ff, fn, n, c, d } = JSON.parse(new TextDecoder().decode(fromB64url(id.slice(5))));
    return {
      formula:    f,
      mode:       m  || 'tex',
      fontSize:   typeof s === 'number' && s > 0 ? s : null,
      fontFamily: ff || null,
      fileName:   fn || null,
      name:       n  || null,
      color:      validColor(c),
      display:    d === 0 ? false : null,
    };
  }
  // Legacy formats: lxs-tex-{b64}, lxs-asc-{b64}, lxs-{b64}
  let encoded, mode;
  if (id.startsWith('lxs-tex-'))      { encoded = id.slice(8); mode = 'tex'; }
  else if (id.startsWith('lxs-asc-')) { encoded = id.slice(8); mode = 'asciimath'; }
  else                                 { encoded = id.slice(4); mode = 'tex'; }
  return {
    formula:    new TextDecoder().decode(fromB64url(encoded)),
    mode,
    fontSize:   null,
    fontFamily: null,
    fileName:   null,
    name:       null,
    color:      null,
    display:    null,
  };
}

const validColor = c => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : null);

// Returns { formula, mode, fontSize, fontFamily, fileName, name, color, display } or null
// if no metadata found. mode is 'tex' | 'asciimath', defaults to 'tex' for backwards
// compatibility. The rest are null when absent (older SVGs, or default values):
// color null means black and display null means display.
export function parseSvgForLatex(svgText) {
  const parser = new DOMParser();
  const doc    = parser.parseFromString(svgText, 'image/svg+xml');
  const svgEl  = doc.querySelector('svg');
  let formula    = null;
  let mode       = 'tex';
  let fontSize   = null;
  let fontFamily = null;
  let fileName   = null;
  let name       = null;
  let color      = null;
  let display    = null;

  // Method 1: <latex-source mode="..."> inside <metadata> — current format
  const lsEl = doc.querySelector('latex-source');
  if (lsEl) {
    formula = lsEl.textContent;
    const m = lsEl.getAttribute('mode');
    if (m === 'asciimath') mode = 'asciimath';

    const fs = parseFloat(lsEl.getAttribute('font-size'));
    if (!isNaN(fs) && fs > 0) fontSize = fs;

    const ff = lsEl.getAttribute('font-family');
    if (ff) fontFamily = ff;

    const fn = lsEl.getAttribute('file-name');
    if (fn) fileName = fn;

    const n = lsEl.getAttribute('name');
    if (n) name = n;

    color = validColor(lsEl.getAttribute('color'));
    if (lsEl.getAttribute('display') === 'inline') display = false;
  }

  // Method 2: id attribute — survives Word's <metadata> stripping.
  // lxs2-{json} carries formula+mode+fontSize+fontFamily+fileName+name.
  // Legacy lxs-tex-/lxs-asc- carry formula+mode only.
  if (!formula && svgEl?.id?.startsWith('lxs')) {
    try {
      const d  = decodeLatexId(svgEl.id);
      formula    = d.formula;
      mode       = d.mode;
      fontSize   = fontSize   ?? d.fontSize;
      fontFamily = fontFamily ?? d.fontFamily;
      fileName   = fileName   ?? d.fileName;
      name       = name       ?? d.name;
      color      = color      ?? d.color;
      display    = display    ?? d.display;
    } catch { /* malformed */ }
  }

  // Method 3: data-latex — backwards compat
  if (!formula && svgEl) formula = svgEl.getAttribute('data-latex');

  if (!formula) return null;
  return { formula: unescapeXml(formula.trim()), mode, fontSize, fontFamily, fileName, name, color, display };
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

// The tEXt chunks of a PNG as { keyword: text }. Text decoded as UTF-8, as we write it.
function pngTextChunks(bytes) {
  const texts = {};
  if (bytes.length < 8 || PNG_SIGNATURE.some((b, i) => bytes[i] !== b)) return texts;
  const dv  = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder();
  for (let i = 8; i + 8 <= bytes.length;) {
    const len  = dv.getUint32(i);
    const type = String.fromCharCode(...bytes.subarray(i + 4, i + 8));
    if (type === 'IEND' || i + 12 + len > bytes.length) break;
    if (type === 'tEXt') {
      const data = bytes.subarray(i + 8, i + 8 + len);
      const sep  = data.indexOf(0);
      if (sep > 0) texts[dec.decode(data.subarray(0, sep))] = dec.decode(data.subarray(sep + 1));
    }
    i += 12 + len;
  }
  return texts;
}

// Same result as parseSvgForLatex, from the bytes of a PNG exported by the editor.
// Since 0.8.0 the PNG carries the SVG's lxs2-… id under 'lxs2'; older ones only the
// source under 'LaTeX', without the mode (taken as LaTeX, which it nearly always was).
export function parsePngForLatex(bytes) {
  const texts = pngTextChunks(bytes);
  if (texts.lxs2?.startsWith('lxs2-')) {
    try {
      const d = decodeLatexId(texts.lxs2);
      if (d.formula) return { ...d, formula: d.formula.trim() };
    } catch { /* malformed: try the plain source */ }
  }
  if (!texts.LaTeX?.trim()) return null;
  return {
    formula: texts.LaTeX.trim(), mode: 'tex', fontSize: null, fontFamily: null,
    fileName: null, name: null, color: null, display: null,
  };
}

const isPng = bytes => PNG_SIGNATURE.every((b, i) => bytes[i] === b);

/**
 * Metadata of an equation image whatever its format: a PNG by its signature,
 * anything else read as SVG text. -> { meta, raster }, meta null when there is
 * none; raster says it was a PNG (or another bitmap), which documents are full of.
 */
export function parseImageForLatex(bytes) {
  if (isPng(bytes)) return { meta: parsePngForLatex(bytes), raster: true };
  const head = new TextDecoder().decode(bytes.subarray(0, 512));
  if (!/<svg\b|<\?xml/.test(head)) return { meta: null, raster: true };   // JPEG, GIF, EMF…
  let meta = null;
  try { meta = parseSvgForLatex(new TextDecoder().decode(bytes)); } catch { /* not one of ours */ }
  return { meta, raster: false };
}
