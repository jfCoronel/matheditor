// Editing one equation in place inside a .docx or .odt that already has its
// equations as images (converted with «Código → SVG» or pasted with Copiar).
//
// An equation is identified by its position among the document's images
// (w:drawing in docx, draw:frame with an image in odt), in document order. The
// position is only valid for the exact bytes it was read from: after any change
// to the file, list again.
//
// Updating never touches the old image files in place. Word stores identical
// images once, so two equal equations can share one file, and overwriting it would
// change both. The edited equation gets files of its own, and the old ones are
// dropped only when nothing else points at them.

import JSZip from 'jszip';
import { parseImageForLatex } from './svgLoader.js';
import { pickerItem } from './docUtils.js';
import { NS, SVG_EXT_URI, ptToEmu } from './ooxml.js';
import { parseXml, serialize, childrenNS, findAll, NO_FOLDERS } from './xmlUtils.js';
import { relationships, partPath as docxPart, ancestorRun, blipRefs, liveRelIds } from './docxRevert.js';
import { nextRelId, addRelationship, ensureContentTypes, safeName, imageRunXml } from './docxInject.js';
import { ODF, addManifestEntry, frameXml, styleXml, STYLE_NAME, automaticStyles, parseFragment as odfFragment } from './odtInject.js';
import { parseFragment as wordFragment } from './ooxml.js';
import { imageBytes, liveHrefs, partPath as odtPart } from './odtRevert.js';
import { AppError } from './appError.js';
import { listPptx, updatePptx, insertPptx, deletePptx, listOdp, insertOdp, odpFrames } from './presEdit.js';

const DOCX = { doc: 'word/document.xml', rels: 'word/_rels/document.xml.rels', types: '[Content_Types].xml' };
const ODT  = { content: 'content.xml', styles: 'styles.xml', manifest: 'META-INF/manifest.xml' };
export const IMAGE_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image';

export const docKind = name => {
  const ext = String(name).split('.').pop().toLowerCase();
  return ['docx', 'odt', 'pptx', 'odp'].includes(ext) ? ext : null;
};

// ------------------------------------------------------------------ listing

/**
 * The equations of a document, as picker items with `index` (their position) added.
 * Images without the editor's metadata are not listed.
 */
export async function listDocEquations(data, kind) {
  const zip = await JSZip.loadAsync(data);
  switch (kind) {
    case 'odt':  return listOdt(zip);
    case 'pptx': return listPptx(zip);
    case 'odp':  return listOdp(zip);
    default:     return listDocx(zip);
  }
}

export async function itemFor(index, path, bytes, entryOrNull) {
  const { meta, raster } = parseImageForLatex(bytes);
  if (!meta?.formula) return null;
  const name = path ? path.split('/').pop() : `#${index + 1}`;
  const extra = raster
    ? { previewUrl: `data:image/png;base64,${await toBase64(bytes, entryOrNull)}` }
    : { content: new TextDecoder().decode(bytes) };
  return { ...pickerItem(name, meta, extra), index };
}

async function toBase64(bytes, entry) {
  if (entry) return entry.async('base64');
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

async function listDocx(zip) {
  const doc  = parseXml(await requireEntry(zip, DOCX.doc).async('string'));
  const rels = relationships(parseXml(await requireEntry(zip, DOCX.rels).async('string')));
  const items = [];
  const drawings = findAll(doc.documentElement, NS.w, 'drawing');
  for (let i = 0; i < drawings.length; i++) {
    const refs   = blipRefs(drawings[i]);
    const target = refs && rels.get(refs.imageRid);
    const entry  = target && zip.file(docxPart(target));
    if (!entry) continue;
    const item = await itemFor(i, docxPart(target), await entry.async('uint8array'), entry);
    if (item) items.push(item);
  }
  return items;
}

// Los marcos con imagen, en orden: la posición de una ecuación es su índice aquí
export const odtFrames = doc =>
  findAll(doc.documentElement, ODF.draw, 'frame').filter(f => findAll(f, ODF.draw, 'image')[0]);

export async function listOdt(zip, framesOf = odtFrames) {
  const doc = parseXml(await requireEntry(zip, ODT.content).async('string'));
  const frames = framesOf(doc);
  const items = [];
  for (let i = 0; i < frames.length; i++) {
    const found = await imageBytes(zip, findAll(frames[i], ODF.draw, 'image')[0]);
    if (!found) continue;
    const item = await itemFor(i, found.path, found.bytes, found.path && zip.file(found.path));
    if (item) items.push(item);
  }
  return items;
}

export function requireEntry(zip, path) {
  const entry = zip.file(path);
  if (!entry) throw new AppError('invalid-doc', { path });
  return entry;
}

/**
 * After reloading the document, the equation that was being edited: same name,
 * source and mode (it may have moved). With several, the nearest to where it was;
 * with none, null.
 */
export function findSameEquation(old, equations) {
  if (!old) return null;
  const matches = equations.filter(e =>
    e.latex === old.latex && e.eqName === old.eqName && e.parsed?.mode === old.parsed?.mode);
  if (!matches.length) return null;
  return matches.reduce((a, b) => (Math.abs(b.index - old.index) < Math.abs(a.index - old.index) ? b : a)).index;
}

// ------------------------------------------------------------------ updating

/**
 * Replaces the equation at `index` with a new rendering and returns the new
 * document bytes.
 *   eq = { svg: string, png: Uint8Array, widthPt, heightPt, depthPt, source, name }
 * Throws Error('equation-gone') when there is no equation image at that position.
 */
export async function updateDocEquation(data, kind, index, eq) {
  const zip = await JSZip.loadAsync(data);
  switch (kind) {
    case 'odt':  await updateOdt(zip, index, eq); break;
    case 'pptx': await updatePptx(zip, index, eq); break;
    case 'odp':  await updateOdt(zip, index, eq, odpFrames); break;
    default:     await updateDocx(zip, index, eq);
  }
  return pack(zip, kind);
}

export async function pack(zip, kind) {
  if (kind === 'odt' || kind === 'odp') {
    // The mimetype entry must stay first and uncompressed for the package to be recognised.
    const mimetype = zip.file('mimetype');
    if (mimetype) zip.file('mimetype', await mimetype.async('string'), { compression: 'STORE' });
  }
  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
  });
}

// 'eq-3' -> 'eq-3', or 'eq-3-2', 'eq-3-3'… if those files exist already
export function freeBase(zip, dir, base, exts) {
  for (let n = 1; ; n++) {
    const name = n === 1 ? base : `${base}-${n}`;
    if (exts.every(ext => !zip.file(`${dir}${name}.${ext}`))) return name;
  }
}

export const baseFor = eq => `eq-${safeName(eq.name || 'ecuacion')}`;

// Apunta un a:blip al PNG de respaldo y, en su extensión, al SVG (la añade si es un
// PNG pegado, para que desde ahora se vea vectorial)
export function pointBlip(doc, blip, pngRid, svgRid) {
  blip.setAttributeNS(NS.r, 'r:embed', pngRid);
  let svgBlip = findAll(blip, NS.asvg, 'svgBlip')[0];
  if (!svgBlip) {
    let extLst = childrenNS(blip, NS.a, 'extLst')[0];
    if (!extLst) extLst = blip.appendChild(doc.createElementNS(NS.a, 'a:extLst'));
    const ext = extLst.appendChild(doc.createElementNS(NS.a, 'a:ext'));
    ext.setAttribute('uri', SVG_EXT_URI);
    svgBlip = ext.appendChild(doc.createElementNS(NS.asvg, 'asvg:svgBlip'));
  }
  svgBlip.setAttributeNS(NS.r, 'r:embed', svgRid);
}

async function updateDocx(zip, index, eq) {
  const doc     = parseXml(await requireEntry(zip, DOCX.doc).async('string'));
  const relsDoc = parseXml(await requireEntry(zip, DOCX.rels).async('string'));
  const rels    = relationships(relsDoc);

  const drawing = findAll(doc.documentElement, NS.w, 'drawing')[index];
  const refs    = drawing && blipRefs(drawing);
  const blip    = drawing && findAll(drawing, NS.a, 'blip')[0];
  if (!refs || !blip) throw new Error('equation-gone');

  // 1. New image files and relationships, like «Código → SVG» writes them.
  const base   = freeBase(zip, 'word/media/', baseFor(eq), ['svg', 'png']);
  const newRid = nextRelId(relsDoc);
  const svgRid = newRid();
  const pngRid = newRid();
  zip.file(`word/media/${base}.svg`, eq.svg, NO_FOLDERS);
  zip.file(`word/media/${base}.png`, eq.png, NO_FOLDERS);
  addRelationship(relsDoc, svgRid, IMAGE_REL, `media/${base}.svg`);
  addRelationship(relsDoc, pngRid, IMAGE_REL, `media/${base}.png`);

  // 2. Point the picture at them. A pasted PNG has no SVG extension yet: add it,
  //    so the equation becomes vector in Word from now on.
  pointBlip(doc, blip, pngRid, svgRid);

  // 3. Real size. A crop left over from the old picture would cut the new one.
  for (const sr of findAll(drawing, NS.a, 'srcRect')) sr.parentNode.removeChild(sr);
  const cx = String(ptToEmu(eq.widthPt));
  const cy = String(ptToEmu(eq.heightPt));
  for (const ext of findAll(drawing, NS.wp, 'extent')) { ext.setAttribute('cx', cx); ext.setAttribute('cy', cy); }
  for (const xfrm of findAll(drawing, NS.a, 'xfrm')) {
    for (const ext of childrenNS(xfrm, NS.a, 'ext')) { ext.setAttribute('cx', cx); ext.setAttribute('cy', cy); }
  }
  const docPr = findAll(drawing, NS.wp, 'docPr')[0];
  if (docPr) docPr.setAttribute('descr', eq.source);

  // 4. Baseline. Within a line of text the image is lowered by what hangs below
  //    the baseline, as «Código → SVG» does; an equation alone in its paragraph
  //    is left where it is.
  const run = ancestorRun(drawing);
  if (run && childrenNS(drawing, NS.wp, 'inline')[0] && !aloneInParagraph(run, drawing)) {
    setPosition(doc, run, -Math.round(eq.depthPt * 2));
  }

  // 5. Drop the old files if nothing else uses them (Word may share them).
  dropUnusedDocx(zip, doc, relsDoc, rels, [refs.svgRid, refs.pngRid]);
  await ensureContentTypesPart(zip, ['svg', 'png']);
  zip.file(DOCX.rels,  serialize(relsDoc), NO_FOLDERS);
  zip.file(DOCX.doc,   serialize(doc), NO_FOLDERS);
}

// Quita los archivos (y sus relaciones) a los que ya no apunta nada del documento
function dropUnusedDocx(zip, doc, relsDoc, rels, rids) {
  const live = liveRelIds(doc);
  for (const rid of new Set(rids)) {
    if (!rid || live.has(rid)) continue;
    const target = rels.get(rid);
    if (target) zip.remove(docxPart(target));
    for (const r of findAll(relsDoc.documentElement, NS.rel, 'Relationship')) {
      if (r.getAttribute('Id') === rid) r.parentNode.removeChild(r);
    }
  }
}

export async function ensureContentTypesPart(zip, extensions) {
  const ctDoc = parseXml(await requireEntry(zip, DOCX.types).async('string'));
  ensureContentTypes(ctDoc, extensions, []);
  zip.file(DOCX.types, serialize(ctDoc), NO_FOLDERS);
}

function aloneInParagraph(run, drawing) {
  let p = run.parentNode;
  while (p && !(p.namespaceURI === NS.w && p.localName === 'p')) p = p.parentNode;
  if (!p) return false;
  const text = findAll(p, NS.w, 't').map(t => t.textContent).join('');
  return !text.trim() && findAll(p, NS.w, 'drawing').every(d => d === drawing);
}

// w:position must sit in its place inside w:rPr (strict readers reject it out of
// order): before the first of these, if any.
const AFTER_POSITION = ['sz', 'szCs', 'highlight', 'u', 'effect', 'bdr', 'shd', 'fitText',
  'vertAlign', 'rtl', 'cs', 'em', 'lang', 'eastAsianLayout', 'specVanish', 'oMath'];

function setPosition(doc, run, halfPoints) {
  let rPr = childrenNS(run, NS.w, 'rPr')[0];
  if (!rPr) {
    if (!halfPoints) return;
    rPr = run.insertBefore(doc.createElementNS(NS.w, 'w:rPr'), run.firstChild);
  }
  let pos = childrenNS(rPr, NS.w, 'position')[0];
  if (!halfPoints) { if (pos) rPr.removeChild(pos); return; }
  if (!pos) {
    pos = doc.createElementNS(NS.w, 'w:position');
    const next = Array.from(rPr.childNodes).find(n => n.nodeType === 1 && AFTER_POSITION.includes(n.localName));
    rPr.insertBefore(pos, next ?? null);
  }
  pos.setAttributeNS(NS.w, 'w:val', String(halfPoints));
}

export async function updateOdt(zip, index, eq, frames = odtFrames) {
  const doc   = parseXml(await requireEntry(zip, ODT.content).async('string'));
  const frame = frames(doc)[index];
  if (!frame) throw new Error('equation-gone');

  // LibreOffice may keep a PNG copy next to the SVG as a second draw:image; the
  // new frame carries only the SVG, as «Código → SVG» writes it.
  const images = findAll(frame, ODF.draw, 'image');
  const oldPaths = images.map(img => img.getAttributeNS(ODF.xlink, 'href')).filter(Boolean).map(odtPart);

  const base = freeBase(zip, 'Pictures/', baseFor(eq), ['svg']);
  const href = `Pictures/${base}.svg`;
  zip.file(href, eq.svg, NO_FOLDERS);

  const img = doc.createElementNS(ODF.draw, 'draw:image');
  img.setAttributeNS(ODF.xlink, 'xlink:href', href);
  img.setAttributeNS(ODF.xlink, 'xlink:type', 'simple');
  img.setAttributeNS(ODF.xlink, 'xlink:show', 'embed');
  img.setAttributeNS(ODF.xlink, 'xlink:actuate', 'onLoad');
  img.setAttributeNS(ODF.draw, 'draw:mime-type', 'image/svg+xml');
  frame.insertBefore(img, images[0]);
  for (const old of images) old.parentNode.removeChild(old);

  frame.setAttributeNS(ODF.svg, 'svg:width',  `${eq.widthPt.toFixed(3)}pt`);
  frame.setAttributeNS(ODF.svg, 'svg:height', `${eq.heightPt.toFixed(3)}pt`);

  await dropUnusedOdt(zip, doc, oldPaths, href);
  zip.file(ODT.content, serialize(doc), NO_FOLDERS);
}

// Borra las imágenes de oldPaths que nadie usa ya, con su entrada del manifiesto, y
// apunta en él la nueva (added), si hay
export async function dropUnusedOdt(zip, doc, oldPaths, added = null) {
  const stylesEntry = zip.file(ODT.styles);
  const stylesDoc   = stylesEntry ? parseXml(await stylesEntry.async('string')) : null;
  const live = liveHrefs([doc, stylesDoc]);
  const gone = new Set(oldPaths.filter(p => !live.has(p)));
  for (const p of gone) zip.remove(p);

  const manifest = zip.file(ODT.manifest);
  if (manifest) {
    const mDoc = parseXml(await manifest.async('string'));
    for (const e of findAll(mDoc.documentElement, ODF.manifest, 'file-entry')) {
      if (gone.has(e.getAttributeNS(ODF.manifest, 'full-path'))) e.parentNode.removeChild(e);
    }
    if (added) addManifestEntry(mDoc, added, 'image/svg+xml');
    zip.file(ODT.manifest, serialize(mDoc), NO_FOLDERS);
  }
}

// ------------------------------------------------------------ insert / delete
//
// Una ecuación nueva va en un párrafo propio, antes o después de otro. Los párrafos
// se cuentan en orden (w:p en docx; text:p y text:h en odt), sin los de cuadros de
// texto, notas ni comentarios: el visor marca los suyos con la misma posición.

const inside = (el, ns, names) => {
  for (let n = el.parentNode; n && n.nodeType === 1; n = n.parentNode) {
    if (n.namespaceURI === ns && names.includes(n.localName)) return true;
  }
  return false;
};

export const docxParagraphs = doc =>
  findAll(doc.documentElement, NS.w, 'p').filter(p => !inside(p, NS.w, ['txbxContent']));

export const odtParagraphs = doc => {
  const text = findAll(doc.documentElement, ODF.office, 'text')[0];
  if (!text) return [];
  return findAll(text, ODF.text, '*').filter(e =>
    (e.localName === 'p' || e.localName === 'h')
    && !inside(e, ODF.draw, ['frame']) && !inside(e, ODF.office, ['annotation'])
    && !inside(e, ODF.text, ['note']));
};

const closestOf = (el, ns, names) => {
  for (let n = el.parentNode; n && n.nodeType === 1; n = n.parentNode) {
    if (n.namespaceURI === ns && names.includes(n.localName)) return n;
  }
  return null;
};

// Los párrafos de la lista, empezando por los más cercanos a la posición dada
function* nearest(list, from) {
  for (let d = 0; d < list.length; d++) {
    if (from - d >= 0 && list[from - d]) yield list[from - d];
    if (d && list[from + d]) yield list[from + d];
  }
}

/**
 * Pone una ecuación nueva en un párrafo propio, antes o después del párrafo
 * place.paragraph (su posición en docxParagraphs / odtParagraphs).
 *   place = { paragraph, after }
 * En una presentación, centrada en un punto de una diapositiva (presEdit.js):
 *   place = { slide, x, y }, con x e y en fracciones del ancho y el alto
 * -> { bytes, index }: el documento nuevo y la posición de la ecuación en él.
 * Throws Error('place-gone') when there is no paragraph at that position.
 */
export async function insertDocEquation(data, kind, place, eq) {
  const zip = await JSZip.loadAsync(data);
  const insert = { odt: insertOdt, pptx: insertPptx, odp: insertOdp }[kind] ?? insertDocx;
  const index = await insert(zip, place, eq);
  return { bytes: await pack(zip, kind), index };
}

// Formato del párrafo nuevo: el de la ecuación sola en su párrafo más cercana (así
// sale como las demás), o centrado si no hay ninguna
function displayPPr(doc, paras, from) {
  for (const p of nearest(paras, from)) {
    const drawing = findAll(p, NS.w, 'drawing').find(d => findAll(d, NS.asvg, 'svgBlip')[0]);
    const run = drawing && ancestorRun(drawing);
    if (!run || !aloneInParagraph(run, drawing)) continue;
    const pPr = childrenNS(p, NS.w, 'pPr')[0];
    if (!pPr) return null;
    const copy = pPr.cloneNode(true);
    // Ni el final de sección ni el salto de página ni la lista van con la copia
    for (const name of ['sectPr', 'pageBreakBefore', 'numPr']) {
      for (const el of childrenNS(copy, NS.w, name)) copy.removeChild(el);
    }
    return copy;
  }
  return wordFragment('<w:pPr><w:jc w:val="center"/></w:pPr>', doc)[0];
}

async function insertDocx(zip, place, eq) {
  const doc     = parseXml(await requireEntry(zip, DOCX.doc).async('string'));
  const relsDoc = parseXml(await requireEntry(zip, DOCX.rels).async('string'));
  const paras   = docxParagraphs(doc);
  const ref     = paras[place.paragraph];
  if (!ref) throw new Error('place-gone');

  const base   = freeBase(zip, 'word/media/', baseFor(eq), ['svg', 'png']);
  const newRid = nextRelId(relsDoc);
  const svgRid = newRid();
  const pngRid = newRid();
  zip.file(`word/media/${base}.svg`, eq.svg, NO_FOLDERS);
  zip.file(`word/media/${base}.png`, eq.png, NO_FOLDERS);
  addRelationship(relsDoc, svgRid, IMAGE_REL, `media/${base}.svg`);
  addRelationship(relsDoc, pngRid, IMAGE_REL, `media/${base}.png`);

  const used = findAll(doc.documentElement, NS.wp, 'docPr')
    .map(d => parseInt(d.getAttribute('id'), 10)).filter(Number.isFinite);
  const [run] = wordFragment(imageRunXml({
    docPrId: Math.max(1000, ...used) + 1, name: eq.name || '', source: eq.source,
    pngRid, svgRid, widthPt: eq.widthPt, heightPt: eq.heightPt, positionHalfPt: 0,
  }), doc);

  const p   = doc.createElementNS(NS.w, 'w:p');
  const pPr = displayPPr(doc, paras, place.paragraph);
  if (pPr) p.appendChild(pPr);
  p.appendChild(run);
  ref.parentNode.insertBefore(p, place.after ? ref.nextSibling : ref);

  await ensureContentTypesPart(zip, ['svg', 'png']);
  zip.file(DOCX.rels, serialize(relsDoc), NO_FOLDERS);
  zip.file(DOCX.doc,  serialize(doc), NO_FOLDERS);
  return findAll(doc.documentElement, NS.w, 'drawing').indexOf(findAll(run, NS.w, 'drawing')[0]);
}

const PARA_STYLE = 'MathEditorEqP';
const odtStyleNamed = (doc, name) =>
  findAll(doc.documentElement, ODF.style, 'style').some(s => s.getAttributeNS(ODF.style, 'name') === name);

// Un párrafo con solo un marco y nada escrito
const odtAlone = p => !p.textContent.trim() && findAll(p, ODF.draw, 'frame').length === 1;

function odtParaStyle(doc, paras, from) {
  for (const p of nearest(paras, from)) {
    if (!odtAlone(p) || !findAll(p, ODF.draw, 'image')[0]) continue;
    const name = p.getAttributeNS(ODF.text, 'style-name');
    if (name) return name;
    break;
  }
  if (!odtStyleNamed(doc, PARA_STYLE)) {
    const xml = `<style:style style:name="${PARA_STYLE}" style:family="paragraph">` +
      `<style:paragraph-properties fo:text-align="center"/></style:style>`;
    for (const n of odfFragment(xml, doc)) automaticStyles(doc).appendChild(n);
  }
  return PARA_STYLE;
}

async function insertOdt(zip, place, eq) {
  const doc   = parseXml(await requireEntry(zip, ODT.content).async('string'));
  const paras = odtParagraphs(doc);
  const ref   = paras[place.paragraph];
  if (!ref) throw new Error('place-gone');

  const base = freeBase(zip, 'Pictures/', baseFor(eq), ['svg']);
  const href = `Pictures/${base}.svg`;
  zip.file(href, eq.svg, NO_FOLDERS);

  if (!odtStyleNamed(doc, STYLE_NAME)) {
    for (const n of odfFragment(styleXml(), doc)) automaticStyles(doc).appendChild(n);
  }
  // Writer quiere nombres de marco distintos
  const names = new Set(findAll(doc.documentElement, ODF.draw, 'frame').map(f => f.getAttributeNS(ODF.draw, 'name')));
  let name = `Ecuación ${eq.name || ''}`.trim();
  for (let n = 2; names.has(name); n++) name = `Ecuación ${eq.name ? `${eq.name}-` : ''}${n}`;

  const [frame] = odfFragment(frameXml({
    styleName: STYLE_NAME, name, href, widthPt: eq.widthPt, heightPt: eq.heightPt,
  }), doc);
  const p = doc.createElementNS(ODF.text, 'text:p');
  p.setAttributeNS(ODF.text, 'text:style-name', odtParaStyle(doc, paras, place.paragraph));
  p.appendChild(frame);
  ref.parentNode.insertBefore(p, place.after ? ref.nextSibling : ref);

  await dropUnusedOdt(zip, doc, [], href);
  zip.file(ODT.content, serialize(doc), NO_FOLDERS);
  return odtFrames(doc).indexOf(frame);
}

/**
 * Quita la ecuación de la posición index. Si estaba sola en su párrafo, se va
 * también el párrafo (salvo que sea el único de su sitio o cierre una sección).
 * Throws Error('equation-gone') when there is no equation image at that position.
 */
export async function deleteDocEquation(data, kind, index) {
  const zip = await JSZip.loadAsync(data);
  switch (kind) {
    case 'odt':  await deleteOdt(zip, index); break;
    case 'pptx': await deletePptx(zip, index); break;
    case 'odp':  await deleteOdt(zip, index, odpFrames); break;
    default:     await deleteDocx(zip, index);
  }
  return pack(zip, kind);
}

async function deleteDocx(zip, index) {
  const doc     = parseXml(await requireEntry(zip, DOCX.doc).async('string'));
  const relsDoc = parseXml(await requireEntry(zip, DOCX.rels).async('string'));
  const rels    = relationships(relsDoc);
  const drawing = findAll(doc.documentElement, NS.w, 'drawing')[index];
  const refs    = drawing && blipRefs(drawing);
  if (!refs) throw new Error('equation-gone');

  const run   = ancestorRun(drawing);
  const p     = closestOf(drawing, NS.w, ['p']);
  const alone = run && aloneInParagraph(run, drawing);
  const onlyDrawing = run && Array.from(run.childNodes)
    .every(n => n.nodeType !== 1 || n === drawing || (n.namespaceURI === NS.w && n.localName === 'rPr'));
  if (onlyDrawing) run.parentNode.removeChild(run);
  else             drawing.parentNode.removeChild(drawing);

  const pPr = p && childrenNS(p, NS.w, 'pPr')[0];
  if (alone && p && !(pPr && childrenNS(pPr, NS.w, 'sectPr')[0])
      && childrenNS(p.parentNode, NS.w, 'p').length > 1) {
    p.parentNode.removeChild(p);
  }

  dropUnusedDocx(zip, doc, relsDoc, rels, [refs.svgRid, refs.pngRid]);
  zip.file(DOCX.rels, serialize(relsDoc), NO_FOLDERS);
  zip.file(DOCX.doc,  serialize(doc), NO_FOLDERS);
}

export async function deleteOdt(zip, index, frames = odtFrames) {
  const doc   = parseXml(await requireEntry(zip, ODT.content).async('string'));
  const frame = frames(doc)[index];
  if (!frame) throw new Error('equation-gone');

  const oldPaths = findAll(frame, ODF.draw, 'image')
    .map(img => img.getAttributeNS(ODF.xlink, 'href')).filter(Boolean).map(odtPart);
  const p     = closestOf(frame, ODF.text, ['p', 'h']);
  const alone = p && odtAlone(p);
  frame.parentNode.removeChild(frame);
  if (alone && Array.from(p.parentNode.childNodes).filter(n => n.nodeType === 1).length > 1) {
    p.parentNode.removeChild(p);
  }

  await dropUnusedOdt(zip, doc, oldPaths);
  zip.file(ODT.content, serialize(doc), NO_FOLDERS);
}

// ------------------------------------------------------------------ viewer

/**
 * A copy of the .docx for the document viewer in which every picture points at
 * its image through a relationship of its own, 'mdxv<position>'. The viewer
 * (docx-preview) keeps the relationship id of each image it draws, so the drawn
 * image says exactly which equation it is, even when the viewer skips a drawing it
 * cannot show or when equal equations share one image file. Not meant to be saved.
 */
export async function tagDocxForViewer(data) {
  const zip     = await JSZip.loadAsync(data);
  const doc     = parseXml(await requireEntry(zip, DOCX.doc).async('string'));
  const relsDoc = parseXml(await requireEntry(zip, DOCX.rels).async('string'));
  const rels    = relationships(relsDoc);

  findAll(doc.documentElement, NS.w, 'drawing').forEach((drawing, i) => {
    const blip   = findAll(drawing, NS.a, 'blip')[0];
    const target = blip && rels.get(blip.getAttributeNS(NS.r, 'embed'));
    if (!target) return;
    addRelationship(relsDoc, `mdxv${i}`, IMAGE_REL, target);
    blip.setAttributeNS(NS.r, 'r:embed', `mdxv${i}`);
  });

  // Cada párrafo, con un marcador 'mdxp<posición>' que el visor convierte en clase
  docxParagraphs(doc).forEach((p, i) => {
    const mark = doc.createElementNS(NS.w, 'w:bookmarkStart');
    mark.setAttributeNS(NS.w, 'w:id', String(900000 + i));
    mark.setAttributeNS(NS.w, 'w:name', `mdxp${i}`);
    const pPr = childrenNS(p, NS.w, 'pPr')[0];
    p.insertBefore(mark, pPr ? pPr.nextSibling : p.firstChild);
  });

  dropDoubleBreaks(doc);
  zip.file(DOCX.doc,  serialize(doc), NO_FOLDERS);
  zip.file(DOCX.rels, serialize(relsDoc), NO_FOLDERS);
  return zip.generateAsync({ type: 'uint8array', compression: 'STORE' });
}

// Word marca al guardar dónde empezaba cada página (w:lastRenderedPageBreak), y el
// visor corta por esas marcas. Tras un salto manual, la página nueva también lleva
// su marca, y se cortaría dos veces (una página en blanco): se quitan las marcas
// sin nada escrito desde el salto anterior.
function dropDoubleBreaks(doc) {
  let content = false;
  for (const el of findAll(doc, NS.w, '*')) {
    switch (el.localName) {
      case 't':       if (el.textContent.trim()) content = true; break;
      case 'drawing': content = true; break;
      case 'br':      if (el.getAttributeNS(NS.w, 'type') === 'page') content = false; break;
      case 'pageBreakBefore':
        if (el.getAttributeNS(NS.w, 'val') !== '0' && el.getAttributeNS(NS.w, 'val') !== 'false') content = false;
        break;
      case 'sectPr':  content = false; break;
      case 'lastRenderedPageBreak':
        if (!content) el.parentNode.removeChild(el);
        content = false;
        break;
    }
  }
}
