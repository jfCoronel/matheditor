// Ecuaciones dentro de una presentación (.pptx de PowerPoint, .odp de Impress):
// listarlas, cambiar una, crear una nueva y borrarla, como docEdit.js hace con los
// documentos de texto.
//
// Una ecuación se identifica por su posición entre las imágenes de todas las
// diapositivas, en el orden de la presentación (p:pic en .pptx; draw:frame con
// draw:image en .odp). Como en docEdit, solo vale para los bytes leídos.
//
// En una presentación todo va en coordenadas: una ecuación nueva se pone como imagen
// flotante centrada en el punto elegido de la diapositiva.
//
// PowerPoint guarda una sola vez las imágenes iguales aunque estén en diapositivas
// distintas: un archivo de imagen solo se borra si ninguna parte lo usa ya.

import { NS, SVG_EXT_URI, ptToEmu } from './ooxml.js';
import { parseXml, serialize, childrenNS, findAll, escapeXml, makeFragmentParser, NO_FOLDERS } from './xmlUtils.js';
import { blipRefs, liveRelIds } from './docxRevert.js';
import { nextRelId, addRelationship } from './docxInject.js';
import { ODF, parseFragment as odfFragment, automaticStyles } from './odtInject.js';
import {
  itemFor, requireEntry, freeBase, baseFor, pointBlip, ensureContentTypesPart, dropUnusedOdt,
  listOdt, IMAGE_REL,
} from './docEdit.js';

export const P   = 'http://schemas.openxmlformats.org/presentationml/2006/main';
export const PRESENTATION = 'urn:oasis:names:tc:opendocument:xmlns:presentation:1.0';
const MC   = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
const PRES = 'ppt/presentation.xml';
const RELS_NS = NS.rel;

const pptFragment = makeFragmentParser({ ...NS, p: P });

const inside = (el, ns, names) => {
  for (let n = el.parentNode; n && n.nodeType === 1; n = n.parentNode) {
    if (n.namespaceURI === ns && names.includes(n.localName)) return true;
  }
  return false;
};
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));

// ------------------------------------------------------------------ paquete .pptx

// 'ppt/slides/slide1.xml' -> 'ppt/slides/_rels/slide1.xml.rels'
export const relsPathOf = part => {
  const i = part.lastIndexOf('/');
  return `${part.slice(0, i + 1)}_rels/${part.slice(i + 1)}.rels`;
};
// La parte a la que apunta un archivo de relaciones: el inverso de relsPathOf
const sourceOfRels = rels => rels.replace(/_rels\/([^/]*)\.rels$/, '$1');

// Destino de una relación, relativo a la carpeta de la parte que la tiene
export function resolvePart(base, target) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/');
  parts.pop();
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

/** Relaciones de una parte: id -> { type, target, path } (sin las externas). */
export async function readRels(zip, part) {
  const entry = zip.file(relsPathOf(part));
  const map = new Map();
  if (!entry) return map;
  const doc = parseXml(await entry.async('string'));
  for (const r of findAll(doc.documentElement, RELS_NS, 'Relationship')) {
    if (r.getAttribute('TargetMode') === 'External') continue;
    const target = r.getAttribute('Target');
    map.set(r.getAttribute('Id'), { type: r.getAttribute('Type'), target, path: resolvePart(part, target) });
  }
  return map;
}

async function relsDocOf(zip, part) {
  const entry = zip.file(relsPathOf(part));
  return parseXml(entry ? await entry.async('string') : `<Relationships xmlns="${RELS_NS}"/>`);
}

/** Las diapositivas, en el orden de la presentación. */
export async function slidePaths(zip) {
  const pres = parseXml(await requireEntry(zip, PRES).async('string'));
  const rels = await readRels(zip, PRES);
  return findAll(pres.documentElement, P, 'sldId')
    .map(s => rels.get(s.getAttributeNS(NS.r, 'id'))?.path)
    .filter(p => p && zip.file(p));
}

/** Tamaño de las diapositivas, en EMU. */
export async function slideSize(zip) {
  const pres = parseXml(await requireEntry(zip, PRES).async('string'));
  const sz = findAll(pres.documentElement, P, 'sldSz')[0];
  return { cx: Number(sz?.getAttribute('cx')) || 9144000, cy: Number(sz?.getAttribute('cy')) || 6858000 };
}

// Las imágenes de una diapositiva, en orden (también las de los grupos). De un
// mc:AlternateContent solo cuenta la opción principal, no la de respaldo.
export const slidePictures = doc =>
  findAll(doc.documentElement, P, 'pic').filter(p => !inside(p, MC, ['Fallback']));

async function readSlide(zip, path) {
  return parseXml(await zip.file(path).async('string'));
}

// La imagen de la posición index: su diapositiva, ya leída
async function locatePic(zip, index) {
  const paths = await slidePaths(zip);
  let base = 0;
  for (let s = 0; s < paths.length; s++) {
    const doc  = await readSlide(zip, paths[s]);
    const pics = slidePictures(doc);
    if (index < base + pics.length) return { path: paths[s], doc, pic: pics[index - base] };
    base += pics.length;
  }
  return null;
}

// Quita de la diapositiva las relaciones que ya no usa, y los archivos a los que
// apuntaban si ninguna otra parte del paquete los usa
async function dropUnusedPptx(zip, slidePath, doc, relsDoc, rids) {
  const live = liveRelIds(doc);
  const candidates = [];
  for (const rid of new Set(rids)) {
    if (!rid || live.has(rid)) continue;
    for (const r of findAll(relsDoc.documentElement, RELS_NS, 'Relationship')) {
      if (r.getAttribute('Id') !== rid) continue;
      candidates.push(resolvePart(slidePath, r.getAttribute('Target')));
      r.parentNode.removeChild(r);
    }
  }
  zip.file(relsPathOf(slidePath), serialize(relsDoc), NO_FOLDERS);
  if (!candidates.length) return;

  const used = new Set();
  for (const [path, entry] of Object.entries(zip.files)) {
    if (entry.dir || !path.endsWith('.rels')) continue;
    const d = parseXml(await entry.async('string'));
    for (const r of findAll(d.documentElement, RELS_NS, 'Relationship')) {
      if (r.getAttribute('TargetMode') !== 'External') used.add(resolvePart(sourceOfRels(path), r.getAttribute('Target')));
    }
  }
  for (const c of candidates) if (!used.has(c)) zip.remove(c);
}

// Los archivos de imagen nuevos de una ecuación y sus relaciones desde la diapositiva
function addMedia(zip, relsDoc, eq) {
  const base   = freeBase(zip, 'ppt/media/', baseFor(eq), ['svg', 'png']);
  const newRid = nextRelId(relsDoc);
  const svgRid = newRid();
  const pngRid = newRid();
  zip.file(`ppt/media/${base}.svg`, eq.svg, NO_FOLDERS);
  zip.file(`ppt/media/${base}.png`, eq.png, NO_FOLDERS);
  addRelationship(relsDoc, svgRid, IMAGE_REL, `../media/${base}.svg`);
  addRelationship(relsDoc, pngRid, IMAGE_REL, `../media/${base}.png`);
  return { svgRid, pngRid };
}

// ------------------------------------------------------------------ .pptx

export async function listPptx(zip) {
  const items = [];
  let index = 0;
  for (const path of await slidePaths(zip)) {
    const doc  = await readSlide(zip, path);
    const rels = await readRels(zip, path);
    for (const pic of slidePictures(doc)) {
      const i = index++;
      const refs  = blipRefs(pic);
      const media = refs && rels.get(refs.imageRid)?.path;
      const entry = media && zip.file(media);
      if (!entry) continue;
      const item = await itemFor(i, media, await entry.async('uint8array'), entry);
      if (item) items.push(item);
    }
  }
  return items;
}

export async function updatePptx(zip, index, eq) {
  const loc  = await locatePic(zip, index);
  const refs = loc && blipRefs(loc.pic);
  const blip = loc && findAll(loc.pic, NS.a, 'blip')[0];
  if (!refs || !blip) throw new Error('equation-gone');
  const { doc, pic, path } = loc;

  const relsDoc = await relsDocOf(zip, path);
  const { svgRid, pngRid } = addMedia(zip, relsDoc, eq);
  pointBlip(doc, blip, pngRid, svgRid);

  // Su tamaño real, sin recortes de la imagen anterior. La esquina se queda donde está.
  for (const sr of findAll(pic, NS.a, 'srcRect')) sr.parentNode.removeChild(sr);
  const spPr = childrenNS(pic, P, 'spPr')[0];
  let xfrm = spPr && childrenNS(spPr, NS.a, 'xfrm')[0];
  if (spPr && !xfrm) {
    // Una imagen en un marcador de posición hereda su sitio: se le da uno propio
    [xfrm] = pptFragment('<a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></a:xfrm>', doc);
    spPr.insertBefore(xfrm, spPr.firstChild);
  }
  for (const ext of xfrm ? childrenNS(xfrm, NS.a, 'ext') : []) {
    ext.setAttribute('cx', String(ptToEmu(eq.widthPt)));
    ext.setAttribute('cy', String(ptToEmu(eq.heightPt)));
  }
  findAll(pic, P, 'cNvPr')[0]?.setAttribute('descr', eq.source);

  await dropUnusedPptx(zip, path, doc, relsDoc, [refs.svgRid, refs.pngRid]);
  await ensureContentTypesPart(zip, ['svg', 'png']);
  zip.file(path, serialize(doc), NO_FOLDERS);
}

const picXml = ({ id, name, source, pngRid, svgRid, x, y, cx, cy }) =>
  `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${escapeXml(name)}" descr="${escapeXml(source)}"/>` +
    `<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>` +
    `<p:blipFill><a:blip r:embed="${pngRid}"><a:extLst>` +
      `<a:ext uri="${SVG_EXT_URI}"><asvg:svgBlip r:embed="${svgRid}"/></a:ext>` +
    `</a:extLst></a:blip><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
    `<p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;

// place = { slide, x, y }: x e y, fracciones (0–1) del ancho y el alto de la diapositiva
export async function insertPptx(zip, place, eq) {
  const paths = await slidePaths(zip);
  const path  = paths[place.slide];
  if (!path) throw new Error('place-gone');
  const size   = await slideSize(zip);
  const doc    = await readSlide(zip, path);
  const spTree = findAll(doc.documentElement, P, 'spTree')[0];
  if (!spTree) throw new Error('place-gone');

  const relsDoc = await relsDocOf(zip, path);
  const { svgRid, pngRid } = addMedia(zip, relsDoc, eq);

  const cx = ptToEmu(eq.widthPt);
  const cy = ptToEmu(eq.heightPt);
  const ids = findAll(doc.documentElement, P, 'cNvPr').map(c => Number(c.getAttribute('id'))).filter(Number.isFinite);
  const id  = Math.max(1, ...ids) + 1;
  const [pic] = pptFragment(picXml({
    id, name: `Ecuación ${eq.name || id}`, source: eq.source, pngRid, svgRid, cx, cy,
    x: Math.round(clamp(place.x * size.cx - cx / 2, 0, size.cx - cx)),
    y: Math.round(clamp(place.y * size.cy - cy / 2, 0, size.cy - cy)),
  }), doc);
  // Encima de todo lo demás, pero antes de la lista de extensiones, que va al final
  spTree.insertBefore(pic, childrenNS(spTree, P, 'extLst')[0] ?? null);

  zip.file(relsPathOf(path), serialize(relsDoc), NO_FOLDERS);
  await ensureContentTypesPart(zip, ['svg', 'png']);
  zip.file(path, serialize(doc), NO_FOLDERS);

  let before = 0;
  for (const p of paths.slice(0, place.slide)) before += slidePictures(await readSlide(zip, p)).length;
  return before + slidePictures(doc).indexOf(pic);
}

export async function deletePptx(zip, index) {
  const loc  = await locatePic(zip, index);
  const refs = loc && blipRefs(loc.pic);
  if (!refs) throw new Error('equation-gone');
  const { doc, pic, path } = loc;
  pic.parentNode.removeChild(pic);
  await dropUnusedPptx(zip, path, doc, await relsDocOf(zip, path), [refs.svgRid, refs.pngRid]);
  zip.file(path, serialize(doc), NO_FOLDERS);
}

// ------------------------------------------------------------------ .odp

export const odpPages = doc => {
  const pres = findAll(doc.documentElement, ODF.office, 'presentation')[0];
  return pres ? childrenNS(pres, ODF.draw, 'page') : [];
};

// Los marcos con imagen de las diapositivas, en orden (sin los de las notas)
export const odpFrames = doc =>
  odpPages(doc).flatMap(page => findAll(page, ODF.draw, 'frame')
    .filter(f => childrenNS(f, ODF.draw, 'image')[0] && !inside(f, PRESENTATION, ['notes'])));

export const listOdp = zip => listOdt(zip, odpFrames);

const CM_PER = { cm: 1, mm: 0.1, in: 2.54, pt: 2.54 / 72, pc: 2.54 / 6, px: 2.54 / 96 };
export const toCm = v => {
  const m = /^(-?[\d.]+)(cm|mm|in|pt|pc|px)$/.exec(String(v ?? '').trim());
  return m ? parseFloat(m[1]) * CM_PER[m[2]] : null;
};

/** Tamaño (en cm) de una diapositiva de Impress: el de la página de su patrón. */
export function odpPageSize(stylesDoc, page) {
  const masters = stylesDoc ? findAll(stylesDoc.documentElement, ODF.style, 'master-page') : [];
  const name = page?.getAttributeNS(ODF.draw, 'master-page-name');
  const master = masters.find(m => m.getAttributeNS(ODF.style, 'name') === name) ?? masters[0];
  const layoutName = master?.getAttributeNS(ODF.style, 'page-layout-name');
  const layout = stylesDoc && findAll(stylesDoc.documentElement, ODF.style, 'page-layout')
    .find(l => l.getAttributeNS(ODF.style, 'name') === layoutName);
  const props = layout && childrenNS(layout, ODF.style, 'page-layout-properties')[0];
  return {
    width:  toCm(props?.getAttributeNS(ODF.fo, 'page-width'))  ?? 28,
    height: toCm(props?.getAttributeNS(ODF.fo, 'page-height')) ?? 15.75,
    master,
  };
}

const ODP_STYLE = 'MathEditorEqG';
const cm = v => `${v.toFixed(3)}cm`;

export async function insertOdp(zip, place, eq) {
  const doc  = parseXml(await requireEntry(zip, 'content.xml').async('string'));
  const page = odpPages(doc)[place.slide];
  if (!page) throw new Error('place-gone');
  const stylesEntry = zip.file('styles.xml');
  const size = odpPageSize(stylesEntry ? parseXml(await stylesEntry.async('string')) : null, page);

  const base = freeBase(zip, 'Pictures/', baseFor(eq), ['svg']);
  const href = `Pictures/${base}.svg`;
  zip.file(href, eq.svg, NO_FOLDERS);

  const hasStyle = findAll(doc.documentElement, ODF.style, 'style')
    .some(s => s.getAttributeNS(ODF.style, 'name') === ODP_STYLE);
  if (!hasStyle) {
    const xml = `<style:style style:name="${ODP_STYLE}" style:family="graphic">` +
      `<style:graphic-properties draw:stroke="none" draw:fill="none"/></style:style>`;
    for (const n of odfFragment(xml, doc)) automaticStyles(doc).appendChild(n);
  }
  // Impress quiere nombres de marco distintos
  const names = new Set(findAll(doc.documentElement, ODF.draw, 'frame').map(f => f.getAttributeNS(ODF.draw, 'name')));
  let name = `Ecuación ${eq.name || ''}`.trim();
  for (let n = 2; names.has(name); n++) name = `Ecuación ${eq.name ? `${eq.name}-` : ''}${n}`;

  const w = eq.widthPt * 2.54 / 72;
  const h = eq.heightPt * 2.54 / 72;
  const x = clamp(place.x * size.width - w / 2, 0, size.width - w);
  const y = clamp(place.y * size.height - h / 2, 0, size.height - h);
  const [frame] = odfFragment(
    `<draw:frame draw:style-name="${ODP_STYLE}" draw:layer="layout" draw:name="${escapeXml(name)}" ` +
      `svg:width="${cm(w)}" svg:height="${cm(h)}" svg:x="${cm(x)}" svg:y="${cm(y)}">` +
      `<draw:image xlink:href="${escapeXml(href)}" xlink:type="simple" xlink:show="embed" ` +
      `xlink:actuate="onLoad" draw:mime-type="image/svg+xml"><text:p/></draw:image>` +
    `</draw:frame>`, doc);
  // Encima de las formas que ya hay; las animaciones y las notas van al final
  const tail = Array.from(page.childNodes).find(n => n.namespaceURI === PRESENTATION
    && (n.localName === 'animations' || n.localName === 'notes'));
  page.insertBefore(frame, tail ?? null);

  await dropUnusedOdt(zip, doc, [], href);
  zip.file('content.xml', serialize(doc), NO_FOLDERS);
  return odpFrames(doc).indexOf(frame);
}
