// Pinta un .odt como HTML sencillo para el visor del documento: párrafos, títulos,
// listas, tablas, los estilos de texto más comunes e imágenes. No busca fidelidad
// (no hay paginación ni objetos flotantes en su sitio), solo que el documento se
// reconozca y que cada ecuación se pueda pulsar donde está.
//
// Las imágenes de los marcos llevan la clase 'mdx-eq-<posición>', con la misma
// posición que usa docEdit (odtFrames), para que pulsar una sea elegirla.

import JSZip from 'jszip';
import { parseXml, findAll } from './xmlUtils.js';
import { ODF } from './odtInject.js';
import { imageBytes } from './odtRevert.js';
import { odtFrames, odtParagraphs } from './docEdit.js';

const TABLE = 'urn:oasis:names:tc:opendocument:xmlns:table:1.0';

// ------------------------------------------------------------------ estilos

const GENERIC = { swiss: 'sans-serif', roman: 'serif', modern: 'monospace', script: 'cursive', decorative: 'fantasy' };

// Estilos con nombre (styles.xml y los automáticos de content.xml), por familia
export function collectStyles(docs) {
  const styles = new Map();          // 'familia:nombre' -> elemento style:style
  const defaults = new Map();        // familia -> style:default-style
  const fonts = new Map();           // nombre de fuente -> familia CSS
  for (const doc of docs) {
    if (!doc) continue;
    for (const s of findAll(doc.documentElement, ODF.style, 'style'))
      styles.set(`${s.getAttributeNS(ODF.style, 'family')}:${s.getAttributeNS(ODF.style, 'name')}`, s);
    for (const s of findAll(doc.documentElement, ODF.style, 'default-style'))
      defaults.set(s.getAttributeNS(ODF.style, 'family'), s);
    for (const f of findAll(doc.documentElement, ODF.style, 'font-face')) {
      // Con su familia genérica detrás: si la letra no está instalada, al menos se
      // parece (sin ella, el navegador pone una con serifa)
      const generic = GENERIC[f.getAttributeNS(ODF.style, 'font-family-generic')];
      const family = f.getAttributeNS(ODF.svg, 'font-family');
      fonts.set(f.getAttributeNS(ODF.style, 'name'), generic ? `${family}, ${generic}` : family);
    }
  }
  return { styles, defaults, fonts };
}

const prop = (el, ns, name) => el?.getAttributeNS(ns, name) || null;
const child = (el, name) => el && Array.from(el.children).find(c => c.namespaceURI === ODF.style && c.localName === name);

// CSS de un estilo, heredando de sus padres y del estilo por defecto de la familia
export function styleCss(ctx, family, name, cache = ctx.cache) {
  const key = `${family}:${name ?? ''}`;
  if (cache.has(key)) return cache.get(key);
  const chain = [];
  for (let n = name, guard = 0; n && guard < 20; guard++) {
    const s = ctx.styles.get(`${family}:${n}`);
    if (!s) break;
    chain.unshift(s);
    n = s.getAttributeNS(ODF.style, 'parent-style-name');
  }
  const def = ctx.defaults.get(family);
  if (def) chain.unshift(def);

  const css = {};
  for (const s of chain) {
    const t = child(s, 'text-properties');
    if (t) {
      const weight = prop(t, ODF.fo, 'font-weight');   if (weight) css.fontWeight = weight;
      const italic = prop(t, ODF.fo, 'font-style');    if (italic) css.fontStyle = italic;
      const size   = prop(t, ODF.fo, 'font-size');     if (size) css.fontSize = size.endsWith('%') ? `${parseFloat(size) / 100}em` : size;
      const color  = prop(t, ODF.fo, 'color');         if (color) css.color = color;
      const font   = prop(t, ODF.style, 'font-name');
      if (font && ctx.fonts.get(font)) {
        const f = ctx.fonts.get(font);
        css.fontFamily = ctx.fallbackFont && !f.includes(',') ? `${f}, ${ctx.fallbackFont}` : f;
      }
      const transform = prop(t, ODF.fo, 'text-transform');  if (transform) css.textTransform = transform;
      const under  = prop(t, ODF.style, 'text-underline-style');
      const strike = prop(t, ODF.style, 'text-line-through-style');
      if (under)  css.underline = under !== 'none';
      if (strike) css.strike = strike !== 'none';
      const pos = prop(t, ODF.style, 'text-position');
      if (pos) css.verticalAlign = pos.startsWith('super') ? 'super' : pos.startsWith('sub') ? 'sub' : null;
      const bg = prop(t, ODF.fo, 'background-color');  if (bg && bg !== 'transparent') css.background = bg;
    }
    const p = child(s, 'paragraph-properties');
    if (p) {
      const align = prop(p, ODF.fo, 'text-align');
      if (align) css.textAlign = { start: 'left', end: 'right' }[align] ?? align;
      for (const [attr, key] of [['margin-left', 'marginLeft'], ['margin-right', 'marginRight'],
        ['margin-top', 'marginTop'], ['margin-bottom', 'marginBottom'], ['text-indent', 'textIndent']]) {
        const v = prop(p, ODF.fo, attr);
        if (v && !v.endsWith('%')) css[key] = v;
      }
      const bg = prop(p, ODF.fo, 'background-color');  if (bg && bg !== 'transparent') css.background = bg;
      const before = prop(p, ODF.fo, 'break-before');  if (before) css.breakBefore = before === 'page';
      const after  = prop(p, ODF.fo, 'break-after');   if (after)  css.breakAfter  = after === 'page';
    }
  }
  cache.set(key, css);
  return css;
}

const NOT_CSS = new Set(['underline', 'strike', 'breakBefore', 'breakAfter']);

export function applyCss(el, css) {
  for (const [k, v] of Object.entries(css)) {
    if (v == null || NOT_CSS.has(k)) continue;
    el.style[k] = v;
  }
  const deco = [css.underline && 'underline', css.strike && 'line-through'].filter(Boolean).join(' ');
  if (deco) el.style.textDecoration = deco;
}

// ------------------------------------------------------------------ contenido

export const mimeOf = (bytes, declared) => {
  if (declared) return declared;
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
  return 'image/svg+xml';
};

export function dataUri(bytes, mime) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(bin)}`;
}

async function renderFrame(ctx, frame) {
  const index = ctx.frameIndex.get(frame);
  const image = Array.from(frame.children).find(c => c.namespaceURI === ODF.draw && c.localName === 'image');
  const width  = frame.getAttributeNS(ODF.svg, 'width');
  const height = frame.getAttributeNS(ODF.svg, 'height');
  const inline = frame.getAttributeNS(ODF.text, 'anchor-type') === 'as-char';

  if (image) {
    const found = await imageBytes(ctx.zip, image);
    if (!found) return null;
    const img = document.createElement('img');
    img.src = dataUri(found.bytes, mimeOf(found.bytes, image.getAttributeNS(ODF.draw, 'mime-type')));
    if (width)  img.style.width  = width;
    if (height) img.style.height = height;
    img.style.verticalAlign = 'middle';
    if (!inline) img.style.display = 'block';
    if (index != null) img.className = `mdx-eq mdx-eq-${index}`;
    return img;
  }
  // Cuadros de texto: su contenido, en un bloque
  const box = Array.from(frame.children).find(c => c.namespaceURI === ODF.draw && c.localName === 'text-box');
  if (!box) return null;
  const div = document.createElement(inline ? 'span' : 'div');
  div.style.display = 'inline-block';
  if (width) div.style.width = width;
  await renderChildren(ctx, box, div);
  return div;
}

const SKIP = new Set([
  `${ODF.text}:sequence-decls`, `${ODF.text}:tracked-changes`, `${ODF.text}:bookmark`,
  `${ODF.text}:bookmark-start`, `${ODF.text}:bookmark-end`,
  `${ODF.office}:forms`, `${ODF.office}:annotation`, `${ODF.office}:annotation-end`,
  `${ODF.text}:note-body`, `${ODF.text}:index-title-template`, `${ODF.text}:table-of-content-source`,
  `${ODF.text}:alphabetical-index-source`, `${ODF.text}:illustration-index-source`,
  `${TABLE}:table-columns`, `${TABLE}:table-column`, `${TABLE}:covered-table-cell`,
  `${ODF.text}:variable-decls`, `${ODF.text}:user-field-decls`,
]);

async function renderNode(ctx, node) {
  if (node.nodeType === 3) return document.createTextNode(node.nodeValue.replace(/\s+/g, ' '));
  if (node.nodeType !== 1) return null;
  const tag = `${node.namespaceURI}:${node.localName}`;
  if (SKIP.has(tag)) return null;
  const T = ODF.text;

  switch (tag) {
    case `${T}:soft-page-break`:
      return breakMarker(true);
    case `${T}:p`:
    case `${T}:h`: {
      const level = Number(node.getAttributeNS(T, 'outline-level')) || 1;
      const el = document.createElement(node.localName === 'h' ? `h${Math.min(level, 6)}` : 'p');
      const css = styleCss(ctx, 'paragraph', node.getAttributeNS(T, 'style-name'));
      applyCss(el, css);
      const pi = ctx.paraIndex.get(node);
      if (pi != null) el.className = `mdx-p mdx-p-${pi}`;
      await renderChildren(ctx, node, el);
      if (!el.childNodes.length) el.appendChild(document.createElement('br'));
      if (!css.breakBefore && !css.breakAfter) return el;
      // Saltos de página manuales del estilo del párrafo
      const frag = document.createDocumentFragment();
      if (css.breakBefore) frag.appendChild(breakMarker());
      frag.appendChild(el);
      if (css.breakAfter) frag.appendChild(breakMarker());
      return frag;
    }
    case `${T}:span`: {
      const el = document.createElement('span');
      applyCss(el, styleCss(ctx, 'text', node.getAttributeNS(T, 'style-name')));
      await renderChildren(ctx, node, el);
      return el;
    }
    case `${T}:a`: {
      const el = document.createElement('span');
      el.className = 'odt-link';
      await renderChildren(ctx, node, el);
      return el;
    }
    case `${T}:s`:
      return document.createTextNode(' '.repeat(Number(node.getAttributeNS(T, 'c')) || 1));
    case `${T}:tab`: {
      const el = document.createElement('span');
      el.className = 'odt-tab';
      return el;
    }
    case `${T}:line-break`:
      return document.createElement('br');
    case `${T}:note`: {
      const cit = findAll(node, T, 'note-citation')[0];
      const el = document.createElement('sup');
      el.textContent = cit?.textContent ?? '*';
      return el;
    }
    case `${T}:list`: {
      const el = document.createElement('ul');
      await renderChildren(ctx, node, el);
      return el;
    }
    case `${T}:list-item`:
    case `${T}:list-header`: {
      const el = document.createElement('li');
      if (node.localName === 'list-header') el.style.listStyle = 'none';
      await renderChildren(ctx, node, el);
      return el;
    }
    case `${TABLE}:table`: {
      const el = document.createElement('table');
      el.className = 'odt-table';
      const body = document.createElement('tbody');
      await renderChildren(ctx, node, body);
      el.appendChild(body);
      return el;
    }
    case `${TABLE}:table-row`: {
      const el = document.createElement('tr');
      await renderChildren(ctx, node, el);
      return el;
    }
    case `${TABLE}:table-cell`: {
      const el = document.createElement('td');
      const cols = Number(node.getAttributeNS(TABLE, 'number-columns-spanned')) || 1;
      const rows = Number(node.getAttributeNS(TABLE, 'number-rows-spanned')) || 1;
      if (cols > 1) el.colSpan = cols;
      if (rows > 1) el.rowSpan = rows;
      await renderChildren(ctx, node, el);
      // Una celda repetida (table:number-columns-repeated) se pinta una vez: basta para leer
      return el;
    }
    case `${ODF.draw}:frame`:
      return renderFrame(ctx, node);
    default: {
      // Secciones, índices, campos… y lo que no se conozca: su contenido, sin más
      const frag = document.createDocumentFragment();
      await renderChildren(ctx, node, frag);
      return frag;
    }
  }
}

export async function renderChildren(ctx, node, into) {
  for (const c of Array.from(node.childNodes)) {
    const out = await renderNode(ctx, c);
    if (out) into.appendChild(out);
  }
}

// ------------------------------------------------------------------ páginas
//
// LibreOffice escribe al guardar dónde acababa cada página (text:soft-page-break),
// y los saltos manuales van en los estilos de párrafo. Se pintan como marcas y
// después se corta el documento por ellas, así las páginas son las que el usuario
// vio en Writer. Si no hay ninguna marca (documentos que no ha guardado Writer, o de
// una sola página; los saltos manuales no bastan), paginateByHeight corta por la altura de la página, ya en pantalla.

function breakMarker(soft = false) {
  const m = document.createElement('span');
  m.className = 'odt-break';
  if (soft) m.dataset.soft = '';
  return m;
}

const hasContent = el => el.textContent.trim() !== '' || !!el.querySelector?.('img, table');

// Corta la página por la marca: lo que va detrás pasa a una página nueva, con copias
// de los elementos que la contienen (un párrafo o una lista partidos entre dos páginas)
function splitAt(marker, page) {
  const levels = [];
  for (let n = marker; n.parentNode !== page; n = n.parentNode) levels.push(n.parentNode);
  const next = page.cloneNode(false);
  const clones = [];
  let holder = next;
  for (let i = levels.length - 1; i >= 0; i--) {
    clones[i] = levels[i].cloneNode(false);
    holder.appendChild(clones[i]);
    holder = clones[i];
  }
  let node = marker;
  for (let i = 0; i < levels.length; i++) {
    while (node.nextSibling) clones[i].appendChild(node.nextSibling);
    node = levels[i];
  }
  while (node.nextSibling) next.appendChild(node.nextSibling);
  marker.remove();
  // Lo que se haya quedado vacío a un lado u otro del corte
  for (const el of [...levels, ...clones]) if (!hasContent(el)) el.remove();
  page.after(next);
  return next;
}

function paginateByMarks(wrapper) {
  const marks = [...wrapper.querySelectorAll('.odt-break')];
  const soft = marks.filter(m => 'soft' in m.dataset).length;
  for (const m of marks) {
    const page = m.closest('.odt-page');
    // Sin nada delante (un salto manual justo tras uno de LibreOffice): no hay página vacía
    const range = document.createRange();
    range.setStart(page, 0);
    range.setEndBefore(m);
    const before = range.cloneContents();
    if (before.textContent.trim() === '' && !before.querySelector('img, table')) { m.remove(); continue; }
    splitAt(m, page);
  }
  return soft;
}

const PX_PER = { pt: 96 / 72, cm: 96 / 2.54, mm: 96 / 25.4, in: 96, px: 1 };
const toPx = v => { const m = /^([\d.]+)(pt|cm|mm|in|px)$/.exec(v ?? ''); return m ? parseFloat(m[1]) * PX_PER[m[2]] : null; };

/**
 * Para los documentos sin marcas de página: ya en pantalla, pasa a una página nueva
 * cada bloque que no cabe en la anterior. Un bloque más alto que una página no se parte.
 */
export function paginateByHeight(host) {
  for (const wrapper of host.querySelectorAll('.odt-wrapper[data-marks="0"]')) {
    const pages = [...wrapper.querySelectorAll('.odt-page')];
    const height = toPx(pages[0]?.dataset.height);
    if (height) for (const first of pages) splitByHeight(first, height);
  }
}

// Desde esta página, pasa a otra nueva cada bloque que se sale, y así con la nueva
function splitByHeight(first, height) {
  let page = first;
  for (let guard = 0; page && guard < 2000; guard++) {
    const cs = getComputedStyle(page);
    const box = page.getBoundingClientRect();
    const scale = box.height / page.offsetHeight || 1;            // zoom en móvil
    const top = box.top + parseFloat(cs.paddingTop) * scale;
    const limit = (height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) * scale;
    const blocks = [...page.children];
    const over = blocks.findIndex((b, i) => i > 0 && b.getBoundingClientRect().bottom - top > limit);
    if (over < 0) return;
    const next = page.cloneNode(false);
    for (const b of blocks.slice(over)) next.appendChild(b);
    page.after(next);
    page = next;
  }
}

// Medidas de la página: la del estilo de página «Standard» o la primera que haya
function pageLayout(stylesDoc) {
  if (!stylesDoc) return null;
  const masters = findAll(stylesDoc.documentElement, ODF.style, 'master-page');
  const name = (masters.find(m => m.getAttributeNS(ODF.style, 'name') === 'Standard') ?? masters[0])
    ?.getAttributeNS(ODF.style, 'page-layout-name');
  const layouts = findAll(stylesDoc.documentElement, ODF.style, 'page-layout');
  const layout = layouts.find(l => l.getAttributeNS(ODF.style, 'name') === name) ?? layouts[0];
  return child(layout, 'page-layout-properties');
}

/**
 * Pinta un .odt para el visor, cortado en páginas por las marcas de Writer. -> los nodos;
 * las imágenes de los marcos llevan la clase 'mdx-eq-<posición>'.
 */
export async function renderOdtForViewer(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const content = parseXml(await zip.file('content.xml').async('string'));
  const stylesEntry = zip.file('styles.xml');
  const stylesDoc = stylesEntry ? parseXml(await stylesEntry.async('string')) : null;

  const ctx = {
    zip,
    ...collectStyles([stylesDoc, content]),
    cache: new Map(),
    frameIndex: new Map(odtFrames(content).map((f, i) => [f, i])),
    paraIndex: new Map(odtParagraphs(content).map((p, i) => [p, i])),
  };

  const page = document.createElement('section');
  page.className = 'odt-page';
  const layout = pageLayout(stylesDoc);
  const width = prop(layout, ODF.fo, 'page-width');
  const height = prop(layout, ODF.fo, 'page-height');
  if (width) page.style.width = width;
  if (height) { page.style.minHeight = height; page.dataset.height = height; }
  for (const side of ['top', 'right', 'bottom', 'left']) {
    const m = prop(layout, ODF.fo, `margin-${side}`);
    if (m) page.style[`padding${side[0].toUpperCase()}${side.slice(1)}`] = m;
  }
  // Letra, tamaño y color por defecto (sin márgenes ni alineación: son de párrafo)
  const { fontFamily, fontSize, color } = styleCss(ctx, 'paragraph', null);
  applyCss(page, { fontFamily, fontSize, color });

  const text = findAll(content.documentElement, ODF.office, 'text')[0];
  if (text) await renderChildren(ctx, text, page);

  const wrapper = document.createElement('div');
  wrapper.className = 'odt-wrapper';
  wrapper.appendChild(page);
  wrapper.dataset.marks = String(paginateByMarks(wrapper));   // solo las de Writer
  return [wrapper];
}
