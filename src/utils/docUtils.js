import { parseSvgForLatex, parsePngForLatex } from './svgLoader.js';
import { AppError } from './appError.js';

// Folder holding the images of each document format
const MEDIA_DIR = {
  odt:  'Pictures/',
  odp:  'Pictures/',
  ods:  'Pictures/',
  docx: 'word/media/',
  pptx: 'ppt/media/',
  xlsx: 'xl/media/',
};

export const DOC_EXTENSIONS = Object.keys(MEDIA_DIR);

const extOf = name => name.split('.').pop().toLowerCase();
const sameEquation = (a, b) =>
  a.formula === b.formula && a.mode === b.mode && (a.name ?? null) === (b.name ?? null);

/**
 * Equations in a document, as picker items:
 *   { name, displayName, eqName, sourceName, content, previewUrl?, latex, parsed }
 * Every SVG is listed (those without metadata too, to inspect them); a PNG only when
 * it carries the editor's metadata — a document is full of other PNGs — and is not
 * just the fallback of an SVG already listed (docx keeps both for each equation).
 */
export async function extractSvgsFromDoc(file) {
  const dir = MEDIA_DIR[extOf(file.name)];
  if (!dir) throw new AppError('unsupported-format', { ext: extOf(file.name) });

  // JSZip solo al abrir un documento: no va en el bundle principal
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(file);
  const svgs = [];
  const pngs = [];

  for (const [path, entry] of Object.entries(zip.files)) {
    if (entry.dir || !path.startsWith(dir)) continue;
    const name = path.split('/').pop();
    if (extOf(path) === 'svg') {
      const content = await entry.async('string');
      svgs.push(pickerItem(name, parseSvgForLatex(content), { content, sourceName: file.name }));
    } else if (extOf(path) === 'png') {
      const bytes  = await entry.async('uint8array');
      const parsed = parsePngForLatex(bytes);
      if (!parsed) continue;
      pngs.push(pickerItem(name, parsed, {
        previewUrl: `data:image/png;base64,${await entry.async('base64')}`,
        sourceName: file.name,
      }));
    }
  }

  const withMeta = svgs.filter(s => s.parsed);
  const results  = [...svgs, ...pngs.filter(p => !withMeta.some(s => sameEquation(s.parsed, p.parsed)))];

  // Equations with metadata first
  results.sort((a, b) => (b.latex ? 1 : 0) - (a.latex ? 1 : 0));
  return results;
}

/** Picker item for an equation read from an SVG or a PNG (parsed may be null). */
export function pickerItem(name, parsed, extra = {}) {
  return {
    name,
    displayName: parsed?.fileName ?? null,
    eqName:      parsed?.name ?? null,
    latex:       parsed?.formula ?? null,
    parsed,
    ...extra,
  };
}

export const isSvgFile = f => extOf(f.name) === 'svg' || f.type === 'image/svg+xml';
export const isPngFile = f => extOf(f.name) === 'png' || f.type === 'image/png';

/** Picker item for a loose .svg or .png file. */
export async function readImageFile(file) {
  if (isPngFile(file)) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    return pickerItem(file.name, parsePngForLatex(bytes), { previewUrl: URL.createObjectURL(file) });
  }
  const content = await file.text();
  return pickerItem(file.name, parseSvgForLatex(content), { content });
}
