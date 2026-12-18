// Pinta las presentaciones (.pptx y .odp) como HTML para el visor: cada diapositiva
// es una sección del tamaño de la diapositiva y cada forma va en su sitio, con su
// fondo, sus líneas, su texto y sus imágenes. No busca fidelidad completa (sin
// efectos, sombras, degradados finos ni geometrías raras), solo que la diapositiva
// se reconozca y que cada ecuación se pueda pulsar donde está.
//
// Las imágenes de ecuación llevan la clase 'mdx-eq-<posición>', con la posición de
// presEdit.js (slidePictures / odpFrames). Cada diapositiva lleva 'pres-slide' y
// data-slide con su número desde 0, para colocar una ecuación nueva.
//
// Las diapositivas se pintan a su tamaño real; fitSlides las escala al ancho del visor.

import JSZip from 'jszip';
import { NS } from './ooxml.js';
import { parseXml, findAll, childrenNS } from './xmlUtils.js';
import { ODF } from './odtInject.js';
import { imageBytes } from './odtRevert.js';
import { slidePaths, slideSize, slidePictures, readRels, P, PRESENTATION, odpPages, odpFrames, odpPageSize, toCm } from './presEdit.js';
import { collectStyles, styleCss, applyCss, renderChildren, dataUri, mimeOf } from './odtViewer.js';

const A   = NS.a;
const MC  = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
const EMU = 12700;                   // EMU por punto
const pt  = emu => `${(emu / EMU).toFixed(2)}pt`;

const el = (tag, cls) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
};
const kids = (node, ns, name) => (node ? childrenNS(node, ns, name) : []);
const kid  = (node, ns, name) => kids(node, ns, name)[0] ?? null;
const elems = node => (node ? Array.from(node.childNodes).filter(n => n.nodeType === 1) : []);
const num = (v, def = null) => { const n = Number(v); return v != null && v !== '' && Number.isFinite(n) ? n : def; };

function slideSection(widthCss, heightCss, widthPx, index) {
  const s = el('section', 'pres-slide');
  s.style.width = widthCss;
  s.style.height = heightCss;
  s.dataset.slide = String(index);
  s.dataset.widthPx = String(widthPx);
  return s;
}

function wrap(slides) {
  const w = el('div', 'pres-wrapper');
  w.append(...slides);
  return [w];
}

/**
 * Escala cada diapositiva al ancho del visor (sin pasar de su tamaño real), también
 * cuando el visor cambia de ancho.
 */
export function fitSlides(host) {
  host.__presObserver?.disconnect();
  const fit = () => {
    const avail = host.clientWidth - 40;
    if (avail <= 0) return;
    for (const s of host.querySelectorAll('.pres-slide')) {
      s.style.zoom = String(Math.min(1, avail / Number(s.dataset.widthPx)));
    }
  };
  fit();
  if (typeof ResizeObserver !== 'undefined') {
    host.__presObserver = new ResizeObserver(fit);
    host.__presObserver.observe(host);
  }
}

// ------------------------------------------------------------------ colores (.pptx)

const hex2rgb = h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const rgb2hex = c => c.map(v => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');

function rgb2hsl([r, g, b]) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hsl2rgb([h, s, l]) {
  if (!s) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}

const PRESET = { black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', gray: '808080' };
const COLOR_TAGS = ['srgbClr', 'schemeClr', 'sysClr', 'prstClr', 'scrgbClr'];

// El color de un elemento que lo contiene (a:solidFill, a:fontRef…), en CSS
function colorOf(ctx, holder, phClr = null) {
  const c = holder && elems(holder).find(e => e.namespaceURI === A && COLOR_TAGS.includes(e.localName));
  if (!c) return null;
  let hex;
  switch (c.localName) {
    case 'srgbClr':  hex = c.getAttribute('val'); break;
    case 'sysClr':   hex = c.getAttribute('lastClr') ?? (c.getAttribute('val') === 'window' ? 'FFFFFF' : '000000'); break;
    case 'prstClr':  hex = PRESET[c.getAttribute('val')] ?? '000000'; break;
    case 'scrgbClr': hex = rgb2hex(['r', 'g', 'b'].map(k => num(c.getAttribute(k), 0) / 100000)); break;
    case 'schemeClr': {
      const v = c.getAttribute('val');
      hex = v === 'phClr' ? phClr?.replace('#', '') : ctx.theme.colors[ctx.clrMap[v] ?? v];
      break;
    }
  }
  if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return null;
  let rgb = hex2rgb(hex);
  let alpha = 1;
  for (const m of elems(c)) {
    const v = num(m.getAttribute('val'), 100000) / 100000;
    switch (m.localName) {
      case 'alpha':  alpha = v; break;
      case 'tint':   rgb = rgb.map(x => x + (1 - x) * (1 - v)); break;
      case 'shade':  rgb = rgb.map(x => x * v); break;
      case 'lumMod': { const h = rgb2hsl(rgb); h[2] *= v; rgb = hsl2rgb(h); break; }
      case 'lumOff': { const h = rgb2hsl(rgb); h[2] += v; rgb = hsl2rgb(h); break; }
    }
  }
  const hx = rgb2hex(rgb);
  return alpha < 1 ? `rgba(${hex2rgb(hx).map(x => Math.round(x * 255)).join(',')},${alpha.toFixed(2)})` : `#${hx}`;
}

function themeInfo(doc) {
  const colors = {};
  const scheme = doc && findAll(doc.documentElement, A, 'clrScheme')[0];
  for (const c of elems(scheme)) {
    const v = elems(c)[0];
    if (!v) continue;
    colors[c.localName] = v.localName === 'sysClr' ? v.getAttribute('lastClr') : v.getAttribute('val');
  }
  const font = name => findAll(doc?.documentElement ?? document.createElement('x'), A, name)[0]
    ?.getElementsByTagNameNS?.(A, 'latin')[0]?.getAttribute('typeface') || null;
  return {
    colors,
    major: doc ? font('majorFont') : null,
    minor: doc ? font('minorFont') : null,
    bgFills: doc ? elems(findAll(doc.documentElement, A, 'bgFillStyleLst')[0]) : [],
    lines: doc ? elems(findAll(doc.documentElement, A, 'lnStyleLst')[0]) : [],
  };
}

const DEFAULT_CLRMAP = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };

function clrMapOf(master) {
  const m = master && findAll(master.doc.documentElement, P, 'clrMap')[0];
  if (!m) return { ...DEFAULT_CLRMAP };
  const map = {};
  for (const a of Array.from(m.attributes)) map[a.name] = a.value;
  return map;
}

// ------------------------------------------------------------------ imágenes (.pptx)

const IMAGE_MIME = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp' };

async function imageUrl(ctx, part, rid) {
  const path = part.rels.get(rid)?.path;
  if (!path) return null;
  if (ctx.images.has(path)) return ctx.images.get(path);
  const entry = ctx.zip.file(path);
  const mime = IMAGE_MIME[path.split('.').pop().toLowerCase()];
  const url = entry && mime ? dataUri(await entry.async('uint8array'), mime) : null;
  ctx.images.set(path, url);
  return url;
}

// CSS del relleno de una forma: color, imagen o degradado. -> objeto CSS, o null si no dice nada
async function fillCss(ctx, part, spPr, phClr) {
  for (const f of elems(spPr)) {
    if (f.namespaceURI !== A) continue;
    switch (f.localName) {
      case 'noFill':    return { background: 'none' };
      case 'solidFill': return { background: colorOf(ctx, f, phClr) ?? 'none' };
      case 'gradFill': {
        const stops = findAll(f, A, 'gs').map(g => `${colorOf(ctx, g, phClr) ?? 'transparent'} ${num(g.getAttribute('pos'), 0) / 1000}%`);
        const ang = num(findAll(f, A, 'lin')[0]?.getAttribute('ang'), 5400000) / 60000;
        return stops.length ? { background: `linear-gradient(${ang + 90}deg, ${stops.join(', ')})` } : null;
      }
      case 'blipFill': {
        const blip = kid(f, A, 'blip');
        const url = blip && await imageUrl(ctx, part, blip.getAttributeNS(NS.r, 'embed'));
        if (!url) return null;
        const alpha = findAll(blip, A, 'alphaModFix')[0];
        return {
          background: `url("${url}") center / 100% 100% no-repeat`,
          ...(alpha && { opacity: String(num(alpha.getAttribute('amt'), 100000) / 100000) }),
        };
      }
    }
  }
  return null;
}

function lineCss(ctx, ln, style) {
  if (ln && kid(ln, A, 'noFill')) return null;
  let color = ln && colorOf(ctx, kid(ln, A, 'solidFill'));
  let width = num(ln?.getAttribute('w'));
  const ref = style && kid(style, A, 'lnRef');
  if (!color && ref && num(ref.getAttribute('idx'), 0) > 0) {
    color = colorOf(ctx, ref);
    width ??= num(ctx.theme.lines[num(ref.getAttribute('idx')) - 1]?.getAttribute('w'));
  }
  return color ? { color, width: Math.max(0.75, (width ?? 9525) / EMU) } : null;
}

// ------------------------------------------------------------------ marcadores de posición (.pptx)

const phOf = node => {
  const ph = findAll(node, P, 'ph')[0];
  return ph ? { type: ph.getAttribute('type') || 'obj', idx: ph.getAttribute('idx') } : null;
};
const masterType = t => ({ ctrTitle: 'title', subTitle: 'body', obj: 'body', tbl: 'body', chart: 'body', pic: 'body', media: 'body', clipArt: 'body', dgm: 'body' }[t] ?? t);

// El marcador del diseño o del patrón del que hereda una forma
function findPh(part, ph, byIdx) {
  if (!part) return null;
  const shapes = findAll(findAll(part.doc.documentElement, P, 'spTree')[0] ?? part.doc.documentElement, P, '*')
    .filter(n => n.localName === 'sp' || n.localName === 'pic');
  if (byIdx && ph.idx != null) {
    const same = shapes.find(s => phOf(s)?.idx === ph.idx);
    if (same) return same;
  }
  const t = byIdx ? ph.type : masterType(ph.type);
  return shapes.find(s => { const p = phOf(s); return p && (byIdx ? p.type : masterType(p.type)) === t; })
    ?? (byIdx ? shapes.find(s => { const p = phOf(s); return p && masterType(p.type) === masterType(t); }) : null);
}

// La forma y aquello de lo que hereda: [{ node, part }], de la más concreta a la más general
function chainOf(ctx, node, part) {
  const chain = [{ node, part }];
  const ph = phOf(node);
  if (!ph) return chain;
  if (part === ctx.slide) {
    const l = findPh(ctx.layout, ph, true);
    if (l) chain.push({ node: l, part: ctx.layout });
  }
  if (part !== ctx.master) {
    const m = findPh(ctx.master, ph, false);
    if (m) chain.push({ node: m, part: ctx.master });
  }
  return chain;
}

const spPrOf = node => kid(node, P, 'spPr');
const xfrmOf = node => kid(spPrOf(node), A, 'xfrm') ?? kid(node, P, 'xfrm');

function boxOf(chain) {
  for (const { node } of chain) {
    const x = xfrmOf(node);
    const off = kid(x, A, 'off'), ext = kid(x, A, 'ext');
    if (off && ext) {
      return {
        x: num(off.getAttribute('x'), 0), y: num(off.getAttribute('y'), 0),
        cx: num(ext.getAttribute('cx'), 0), cy: num(ext.getAttribute('cy'), 0),
        rot: num(x.getAttribute('rot'), 0) / 60000,
        flipH: x.getAttribute('flipH') === '1', flipV: x.getAttribute('flipV') === '1',
      };
    }
  }
  return null;
}

// Posiciona un elemento en la diapositiva; tf pasa de las coordenadas de un grupo a las de la diapositiva
function place(node, box, tf) {
  const b = tf(box);
  Object.assign(node.style, {
    position: 'absolute', left: pt(b.x), top: pt(b.y), width: pt(Math.max(b.cx, 1)), height: pt(Math.max(b.cy, 1)),
  });
  const t = [];
  if (box.rot) t.push(`rotate(${box.rot}deg)`);
  if (box.flipH) t.push('scaleX(-1)');
  if (box.flipV) t.push('scaleY(-1)');
  if (t.length) node.style.transform = t.join(' ');
  return node;
}

// ------------------------------------------------------------------ texto (.pptx)

const TITLE_TYPES = new Set(['title', 'ctrTitle']);
const OTHER_TYPES = new Set(['dt', 'ftr', 'sldNum', 'hdr']);

// Propiedades de párrafo y de texto, sumando de lo general a lo concreto
function mergeP(acc, pPr, ctx, phClr) {
  if (!pPr) return acc;
  for (const a of ['algn', 'marL', 'indent']) if (pPr.hasAttribute(a)) acc[a] = pPr.getAttribute(a);
  for (const c of elems(pPr)) {
    switch (c.localName) {
      case 'buNone': acc.bullet = null; break;
      case 'buChar': acc.bullet = { char: c.getAttribute('char') }; break;
      case 'buAutoNum': acc.bullet = { auto: c.getAttribute('type') || 'arabicPeriod', start: num(c.getAttribute('startAt'), 1) }; break;
      case 'buFont': acc.buFont = c.getAttribute('typeface'); break;
      case 'lnSpc': { const p = kid(c, A, 'spcPct'); if (p) acc.lnSpc = num(p.getAttribute('val'), 100000) / 100000; break; }
      case 'spcBef': {
        const p = kid(c, A, 'spcPts'), q = kid(c, A, 'spcPct');
        acc.spcBef = p ? { pt: num(p.getAttribute('val'), 0) / 100 } : q ? { pct: num(q.getAttribute('val'), 0) / 100000 } : acc.spcBef;
        break;
      }
      case 'defRPr': mergeR(acc.r, c, ctx, phClr); break;
    }
  }
  return acc;
}

function mergeR(r, rPr, ctx, phClr) {
  if (!rPr) return r;
  const sz = num(rPr.getAttribute('sz'));        if (sz) r.sz = sz / 100;
  for (const a of ['b', 'i']) if (rPr.hasAttribute(a)) r[a] = rPr.getAttribute(a) === '1' || rPr.getAttribute(a) === 'true';
  if (rPr.hasAttribute('u'))      r.u = rPr.getAttribute('u') !== 'none';
  if (rPr.hasAttribute('strike')) r.strike = rPr.getAttribute('strike') !== 'noStrike';
  if (rPr.hasAttribute('cap'))    r.cap = rPr.getAttribute('cap');
  if (rPr.hasAttribute('baseline')) r.baseline = num(rPr.getAttribute('baseline'), 0);
  const fill = kid(rPr, A, 'solidFill');
  if (fill) r.color = colorOf(ctx, fill, phClr) ?? r.color;
  const latin = kid(rPr, A, 'latin');
  if (latin?.getAttribute('typeface')) r.font = latin.getAttribute('typeface');
  return r;
}

const fontCss = (ctx, f) => {
  const name = f === '+mj-lt' ? ctx.theme.major : f === '+mn-lt' ? ctx.theme.minor : f;
  return name && !name.startsWith('+') ? `"${name}", sans-serif` : 'sans-serif';
};

function runCss(ctx, span, r, scale) {
  span.style.fontSize = `${((r.sz ?? 18) * scale).toFixed(2)}pt`;
  if (r.b) span.style.fontWeight = 'bold';
  if (r.i) span.style.fontStyle = 'italic';
  const deco = [r.u && 'underline', r.strike && 'line-through'].filter(Boolean).join(' ');
  if (deco) span.style.textDecoration = deco;
  if (r.cap === 'all') span.style.textTransform = 'uppercase';
  if (r.cap === 'small') span.style.fontVariant = 'small-caps';
  if (r.baseline) span.style.verticalAlign = r.baseline > 0 ? 'super' : 'sub';
  if (r.color) span.style.color = r.color;
  span.style.fontFamily = fontCss(ctx, r.font);
}

// Las listas de estilos que se aplican a un nivel de un cuadro de texto, de lo
// general a lo concreto: los del documento y del patrón, y los de cada forma de la cadena
function levelSources(ctx, chain, lvl) {
  const name = `lvl${lvl + 1}pPr`;
  const ph = phOf(chain[0].node);
  const out = [];
  const def = findAll(ctx.presDoc.documentElement, P, 'defaultTextStyle')[0];
  if (def) out.push(kid(def, A, name));
  const tx = findAll(ctx.master?.doc.documentElement ?? ctx.presDoc.documentElement, P, 'txStyles')[0];
  if (tx) {
    const which = !ph ? 'otherStyle' : TITLE_TYPES.has(ph.type) ? 'titleStyle' : OTHER_TYPES.has(ph.type) ? 'otherStyle' : 'bodyStyle';
    out.push(kid(kid(tx, P, which), A, name));
  }
  for (const { node } of [...chain].reverse()) out.push(kid(kid(kid(node, P, 'txBody'), A, 'lstStyle'), A, name));
  return out.filter(Boolean);
}

const AUTO_NUM = {
  alphaLc: n => String.fromCharCode(96 + ((n - 1) % 26) + 1), alphaUc: n => String.fromCharCode(64 + ((n - 1) % 26) + 1),
  romanLc: n => roman(n).toLowerCase(), romanUc: n => roman(n),
};
function roman(n) {
  const r = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let out = '';
  for (const [v, s] of r) while (n >= v) { out += s; n -= v; }
  return out;
}
function autoLabel(type, n) {
  const kind = Object.keys(AUTO_NUM).find(k => type.startsWith(k));
  const body = kind ? AUTO_NUM[kind](n) : String(n);
  return type.endsWith('ParenBoth') ? `(${body})` : type.endsWith('ParenR') ? `${body})` : `${body}.`;
}

function renderTextBody(ctx, chain, txBody, { phClr, slideNumber }) {
  // Del más general al más concreto: bodyPr de la cadena
  const body = {};
  for (const { node } of [...chain].reverse()) {
    const bp = kid(kid(node, P, 'txBody'), A, 'bodyPr');
    if (!bp) continue;
    for (const a of ['anchor', 'lIns', 'tIns', 'rIns', 'bIns', 'wrap']) if (bp.hasAttribute(a)) body[a] = bp.getAttribute(a);
    const auto = kid(bp, A, 'normAutofit');
    if (auto && node === chain[0].node) body.scale = num(auto.getAttribute('fontScale'), 100000) / 100000;
  }
  const box = el('div', 'pres-text');
  Object.assign(box.style, {
    paddingLeft: pt(num(body.lIns, 91440)), paddingRight: pt(num(body.rIns, 91440)),
    paddingTop: pt(num(body.tIns, 45720)), paddingBottom: pt(num(body.bIns, 45720)),
    justifyContent: { ctr: 'center', b: 'flex-end' }[body.anchor] ?? 'flex-start',
    whiteSpace: body.wrap === 'none' ? 'nowrap' : 'normal',
  });
  const scale = body.scale ?? 1;
  const counters = [];
  for (const p of kids(txBody, A, 'p')) {
    const pPr = kid(p, A, 'pPr');
    const lvl = num(pPr?.getAttribute('lvl'), 0);
    const acc = { r: {}, bullet: null };
    for (const src of levelSources(ctx, chain, lvl)) mergeP(acc, src, ctx, phClr);
    mergeP(acc, pPr, ctx, phClr);

    const div = el('div', 'pres-p');
    div.style.textAlign = { ctr: 'center', r: 'right', just: 'justify', dist: 'justify' }[acc.algn] ?? 'left';
    div.style.paddingLeft = pt(num(acc.marL, 0));
    div.style.textIndent = pt(num(acc.indent, 0));
    const size = (acc.r.sz ?? 18) * scale;
    div.style.lineHeight = String(1.2 * (acc.lnSpc ?? 1));
    if (acc.spcBef) div.style.marginTop = `${(acc.spcBef.pt ?? acc.spcBef.pct * size).toFixed(2)}pt`;

    const runs = elems(p).filter(n => ['r', 'br', 'fld'].includes(n.localName));
    const hasText = runs.some(r => r.textContent);
    counters.length = lvl + 1;
    if (acc.bullet && hasText) {
      const b = el('span', 'pres-bullet');
      if (acc.bullet.auto) {
        counters[lvl] = (counters[lvl] ?? acc.bullet.start - 1) + 1;
        b.textContent = autoLabel(acc.bullet.auto, counters[lvl]);
      } else {
        const symbolic = /wingdings|symbol/i.test(acc.buFont ?? '');
        b.textContent = symbolic ? '•' : acc.bullet.char || '•';
      }
      // Del tamaño y el color del primer texto del párrafo, como en PowerPoint
      const first = runs.find(r => r.localName !== 'br');
      runCss(ctx, b, mergeR({ ...acc.r }, kid(first, A, 'rPr'), ctx, phClr), scale);
      b.style.fontWeight = 'normal';
      b.style.fontStyle = 'normal';
      b.style.textDecoration = 'none';
      div.appendChild(b);
    }
    for (const run of runs) {
      if (run.localName === 'br') { div.appendChild(el('br')); continue; }
      const r = mergeR({ ...acc.r }, kid(run, A, 'rPr'), ctx, phClr);
      const span = el('span');
      runCss(ctx, span, r, scale);
      span.textContent = run.localName === 'fld' && run.getAttribute('type') === 'slidenum'
        ? String(slideNumber) : kid(run, A, 't')?.textContent ?? '';
      div.appendChild(span);
    }
    if (!hasText) {
      // Un párrafo vacío ocupa su línea, a su tamaño
      const r = mergeR({ ...acc.r }, kid(p, A, 'endParaRPr'), ctx, phClr);
      const span = el('span');
      runCss(ctx, span, r, scale);
      span.textContent = '\u00a0';
      div.appendChild(span);
    }
    box.appendChild(div);
  }
  return box;
}

// ------------------------------------------------------------------ formas (.pptx)

const identity = b => b;

// Transformación de las coordenadas de un grupo a las de quien lo contiene
function groupTf(grp, outer) {
  const x = kid(kid(grp, P, 'grpSpPr'), A, 'xfrm');
  const off = kid(x, A, 'off'), ext = kid(x, A, 'ext'), chOff = kid(x, A, 'chOff'), chExt = kid(x, A, 'chExt');
  if (!off || !ext || !chOff || !chExt) return outer;
  const sx = num(ext.getAttribute('cx'), 0) / (num(chExt.getAttribute('cx'), 0) || 1);
  const sy = num(ext.getAttribute('cy'), 0) / (num(chExt.getAttribute('cy'), 0) || 1);
  const ox = num(off.getAttribute('x'), 0), oy = num(off.getAttribute('y'), 0);
  const cx0 = num(chOff.getAttribute('x'), 0), cy0 = num(chOff.getAttribute('y'), 0);
  return b => outer({ ...b, x: ox + (b.x - cx0) * sx, y: oy + (b.y - cy0) * sy, cx: b.cx * sx, cy: b.cy * sy });
}

async function renderTree(ctx, part, tree, out, { skipPh = false, tf = identity } = {}) {
  for (const node of elems(tree)) {
    if (node.namespaceURI === MC && node.localName === 'AlternateContent') {
      const choice = kid(node, MC, 'Choice');
      if (choice) await renderTree(ctx, part, choice, out, { skipPh, tf });
      continue;
    }
    if (node.namespaceURI !== P) continue;
    if (skipPh && phOf(node) && node.localName !== 'grpSp') continue;
    try {
      switch (node.localName) {
        case 'sp':           await renderSp(ctx, part, node, out, tf); break;
        case 'pic':          await renderPic(ctx, part, node, out, tf); break;
        case 'cxnSp':        renderLine(ctx, node, chainOf(ctx, node, part), out, tf); break;
        case 'grpSp':        await renderTree(ctx, part, node, out, { skipPh, tf: groupTf(node, tf) }); break;
        case 'graphicFrame': renderGraphicFrame(ctx, part, node, out, tf); break;
      }
    } catch (e) {
      console.warn('Forma que no se pudo pintar', e);   // una forma rara no debe tumbar la diapositiva
    }
  }
}

const geometryOf = chain => {
  for (const { node } of chain) {
    const g = kid(spPrOf(node), A, 'prstGeom');
    if (g) return g.getAttribute('prst');
    if (kid(spPrOf(node), A, 'custGeom')) return 'cust';
  }
  return 'rect';
};

function renderLine(ctx, node, chain, out, tf) {
  const box = boxOf(chain);
  const line = lineCss(ctx, kid(spPrOf(node), A, 'ln'), kid(node, P, 'style'));
  if (!box || !line) return;
  const b = tf(box);
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  const w = Math.max(b.cx / EMU, line.width), h = Math.max(b.cy / EMU, line.width);
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  Object.assign(svg.style, { position: 'absolute', left: pt(b.x), top: pt(b.y), width: `${w}pt`, height: `${h}pt`, overflow: 'visible' });
  const l = document.createElementNS(svgNS, 'line');
  const [x1, x2] = box.flipH ? [w, 0] : [0, w];
  const [y1, y2] = box.flipV ? [h, 0] : [0, h];
  const flat = b.cy === 0, upright = b.cx === 0;
  l.setAttribute('x1', upright ? w / 2 : x1); l.setAttribute('x2', upright ? w / 2 : x2);
  l.setAttribute('y1', flat ? h / 2 : y1);    l.setAttribute('y2', flat ? h / 2 : y2);
  l.setAttribute('stroke', line.color);
  l.setAttribute('stroke-width', line.width);
  svg.appendChild(l);
  out.appendChild(svg);
}

async function renderSp(ctx, part, node, out, tf) {
  const chain = chainOf(ctx, node, part);
  const geom = geometryOf(chain);
  if (geom === 'line' || geom.startsWith('straightConnector')) { renderLine(ctx, node, chain, out, tf); return; }
  const box = boxOf(chain);
  if (!box) return;
  const div = place(el('div', 'pres-shape'), box, tf);

  // Relleno: el de la forma o el heredado del marcador; si no, el de su estilo
  const style = kid(node, P, 'style');
  const fillRef = style && kid(style, A, 'fillRef');
  const phClr = fillRef ? colorOf(ctx, fillRef) : null;
  let fill = null;
  for (const { node: n, part: p } of chain) { fill = await fillCss(ctx, p, spPrOf(n), phClr); if (fill) break; }
  if (!fill && fillRef && num(fillRef.getAttribute('idx'), 0) > 0 && phClr) fill = { background: phClr };
  if (fill) Object.assign(div.style, fill);
  let ln = null;
  for (const { node: n } of chain) { ln = kid(spPrOf(n), A, 'ln'); if (ln) break; }
  const line = lineCss(ctx, ln, style);
  if (line) div.style.border = `${line.width}pt solid ${line.color}`;
  if (geom === 'ellipse') div.style.borderRadius = '50%';
  else if (geom === 'roundRect') div.style.borderRadius = '8%';

  const txBody = kid(node, P, 'txBody');
  // Un marcador vacío no enseña nada en la presentación (su «Haga clic…» tampoco)
  if (txBody && txBody.textContent.trim()) {
    const fontRef = style && kid(style, A, 'fontRef');
    div.appendChild(renderTextBody(ctx, chain, txBody, { phClr: fontRef ? colorOf(ctx, fontRef) : null, slideNumber: ctx.number }));
  }
  if (fill || line || div.childNodes.length) out.appendChild(div);
}

async function renderPic(ctx, part, node, out, tf) {
  const chain = chainOf(ctx, node, part);
  const box = boxOf(chain);
  const blip = findAll(node, A, 'blip')[0];
  if (!box || !blip) return;
  const svgRid = findAll(blip, NS.asvg, 'svgBlip')[0]?.getAttributeNS(NS.r, 'embed');
  const url = (svgRid && await imageUrl(ctx, part, svgRid)) || await imageUrl(ctx, part, blip.getAttributeNS(NS.r, 'embed'));
  const index = part === ctx.slide ? ctx.picIndex.get(node) : undefined;
  if (!url) {
    // Formatos que el navegador no pinta (EMF, WMF, TIFF): un hueco en su sitio
    if (index == null) out.appendChild(place(el('div', 'pres-missing'), box, tf));
    return;
  }
  const img = place(el('img', index != null ? `mdx-eq mdx-eq-${index}` : ''), box, tf);
  img.src = url;
  img.alt = '';
  const alpha = findAll(blip, A, 'alphaModFix')[0];
  if (alpha) img.style.opacity = String(num(alpha.getAttribute('amt'), 100000) / 100000);
  out.appendChild(img);
}

function renderGraphicFrame(ctx, part, node, out, tf) {
  const box = boxOf([{ node }]);
  const tbl = findAll(node, A, 'tbl')[0];
  if (!box || !tbl) return;
  const div = place(el('div', 'pres-shape'), box, tf);
  const table = el('table', 'pres-table');
  const cols = findAll(tbl, A, 'gridCol').map(c => num(c.getAttribute('w'), 0));
  const colgroup = el('colgroup');
  for (const w of cols) { const c = el('col'); c.style.width = pt(w); colgroup.appendChild(c); }
  table.appendChild(colgroup);
  for (const tr of kids(tbl, A, 'tr')) {
    const row = el('tr');
    row.style.height = pt(num(tr.getAttribute('h'), 0));
    for (const tc of kids(tr, A, 'tc')) {
      if (tc.getAttribute('hMerge') === '1' || tc.getAttribute('vMerge') === '1') continue;
      const td = el('td');
      if (num(tc.getAttribute('gridSpan'), 1) > 1) td.colSpan = num(tc.getAttribute('gridSpan'));
      if (num(tc.getAttribute('rowSpan'), 1) > 1) td.rowSpan = num(tc.getAttribute('rowSpan'));
      const fill = kid(kid(tc, A, 'tcPr'), A, 'solidFill');
      if (fill) td.style.background = colorOf(ctx, fill) ?? '';
      const tx = kid(tc, A, 'txBody');
      if (tx) td.appendChild(renderTextBody(ctx, [{ node: tc, part }], tx, { slideNumber: ctx.number }));
      row.appendChild(td);
    }
    table.appendChild(row);
  }
  div.appendChild(table);
  out.appendChild(div);
}

// El fondo de la diapositiva: el suyo, el de su diseño o el de su patrón
async function backgroundCss(ctx) {
  for (const part of [ctx.slide, ctx.layout, ctx.master]) {
    const bg = part && findAll(part.doc.documentElement, P, 'bg')[0];
    if (!bg) continue;
    const bgPr = kid(bg, P, 'bgPr');
    if (bgPr) { const f = await fillCss(ctx, part, bgPr, null); if (f) return f; }
    const ref = kid(bg, P, 'bgRef');
    if (ref) {
      const color = colorOf(ctx, ref);
      const style = ctx.theme.bgFills[num(ref.getAttribute('idx'), 1001) - 1001];
      if (style) {
        const holder = document.implementation.createDocument(A, 'x');
        holder.documentElement.appendChild(holder.importNode(style, true));
        const f = await fillCss(ctx, part, holder.documentElement, color);
        if (f) return f;
      }
      if (color) return { background: color };
    }
  }
  return { background: '#ffffff' };
}

const relOfType = (rels, type) => [...rels.values()].find(r => r.type?.endsWith(`/${type}`))?.path ?? null;
const showsMaster = part => part?.doc.documentElement.getAttribute('showMasterSp') !== '0';

/** Pinta un .pptx para el visor. -> los nodos (un envoltorio con las diapositivas). */
export async function renderPptxForViewer(bytes) {
  const zip  = await JSZip.loadAsync(bytes);
  const size = await slideSize(zip);
  const presDoc = parseXml(await zip.file('ppt/presentation.xml').async('string'));
  const parts = new Map();
  const load = part => {
    if (!part || !zip.file(part)) return null;
    if (!parts.has(part)) parts.set(part, (async () => ({
      part, doc: parseXml(await zip.file(part).async('string')), rels: await readRels(zip, part),
    }))());
    return parts.get(part);
  };
  const images = new Map();
  const slides = [];
  let eqIndex = 0;
  const paths = await slidePaths(zip);
  for (let s = 0; s < paths.length; s++) {
    const slide  = await load(paths[s]);
    const layout = await load(relOfType(slide.rels, 'slideLayout'));
    const master = layout && await load(relOfType(layout.rels, 'slideMaster'));
    const theme  = master && await load(relOfType(master.rels, 'theme'));
    const picIndex = new Map(slidePictures(slide.doc).map(p => [p, eqIndex++]));
    const ctx = { zip, presDoc, slide, layout, master, theme: themeInfo(theme?.doc), clrMap: clrMapOf(master), picIndex, images, number: s + 1 };

    const section = slideSection(pt(size.cx), pt(size.cy), size.cx / EMU * 96 / 72, s);
    Object.assign(section.style, await backgroundCss(ctx));
    const treeOf = part => part && findAll(part.doc.documentElement, P, 'spTree')[0];
    if (showsMaster(slide) && showsMaster(layout) && master) await renderTree(ctx, master, treeOf(master), section, { skipPh: true });
    if (showsMaster(slide) && layout) await renderTree(ctx, layout, treeOf(layout), section, { skipPh: true });
    await renderTree(ctx, slide, treeOf(slide), section);
    slides.push(section);
  }
  return wrap(slides);
}

// ------------------------------------------------------------------ .odp

const D = ODF.draw;

// Propiedades gráficas de un estilo (relleno, borde, márgenes), heredando de sus padres
function graphicProps(ctx, family, name) {
  const chain = [];
  for (let n = name, guard = 0; n && guard < 20; guard++) {
    const s = ctx.styles.get(`${family}:${n}`);
    if (!s) break;
    chain.unshift(s);
    n = s.getAttributeNS(ODF.style, 'parent-style-name');
  }
  const def = ctx.defaults.get(family);
  if (def) chain.unshift(def);
  const out = {};
  for (const s of chain) {
    for (const g of childrenNS(s, ODF.style, 'graphic-properties').concat(childrenNS(s, ODF.style, 'drawing-page-properties'))) {
      for (const a of Array.from(g.attributes)) out[a.localName] = a.value;
    }
  }
  return out;
}

async function odpFillCss(ctx, g) {
  switch (g.fill) {
    case 'solid':  return { background: g['fill-color'] ?? '#729fcf' };
    case 'bitmap': {
      const img = ctx.fillImages.get(g['fill-image-name']);
      if (!img) return null;
      const found = await imageBytes(ctx.zip, img);
      if (!found) return null;
      const css = { background: `url("${dataUri(found.bytes, mimeOf(found.bytes))}") center / ${g.repeat === 'repeat' ? 'auto' : '100% 100%'} ${g.repeat === 'repeat' ? 'repeat' : 'no-repeat'}` };
      if (g.opacity) css.opacity = String(parseFloat(g.opacity) / 100);
      return css;
    }
    case 'gradient': {
      const grad = ctx.gradients.get(g['fill-gradient-name']);
      const from = grad?.getAttributeNS(D, 'start-color'), to = grad?.getAttributeNS(D, 'end-color');
      if (!from || !to) return null;
      const style = grad.getAttributeNS(D, 'style');
      if (style === 'radial' || style === 'ellipsoid' || style === 'square' || style === 'rectangular') {
        return { background: `radial-gradient(${to}, ${from})` };   // del centro (fin) hacia fuera (inicio)
      }
      // Impress: con 0° va de arriba (inicio) abajo (fin) y el ángulo gira a izquierdas;
      // en CSS, 180deg es hacia abajo y el ángulo gira a derechas. Sin unidad, décimas de grado.
      const raw = grad.getAttributeNS(D, 'angle') ?? '0';
      const angle = /deg$/.test(raw) ? parseFloat(raw) : /rad$/.test(raw) ? parseFloat(raw) * 180 / Math.PI : parseFloat(raw) / 10;
      const css = `linear-gradient(${180 - (angle || 0)}deg, ${from}, ${to})`;
      return { background: style === 'axial' ? `linear-gradient(${180 - (angle || 0)}deg, ${to}, ${from}, ${to})` : css };
    }
    default: return null;
  }
}

const cmCss = v => { const c = toCm(v); return c == null ? null : `${c.toFixed(3)}cm`; };

// draw:transform="rotate (r) translate (x y)": el giro (radianes, a izquierdas) y la posición
function odpTransform(node) {
  const t = node.getAttributeNS(D, 'transform');
  if (!t) return null;
  const rot = /rotate\s*\(\s*([-\d.e]+)\s*\)/.exec(t);
  const tr = /translate\s*\(\s*([-\d.]+\w+)\s+([-\d.]+\w+)\s*\)/.exec(t);
  return { rot: rot ? -parseFloat(rot[1]) * 180 / Math.PI : 0, x: tr?.[1], y: tr?.[2] };
}

function odpPlace(div, node) {
  const tf = odpTransform(node);
  Object.assign(div.style, {
    position: 'absolute',
    left: cmCss(tf?.x ?? node.getAttributeNS(ODF.svg, 'x')) ?? '0',
    top:  cmCss(tf?.y ?? node.getAttributeNS(ODF.svg, 'y')) ?? '0',
  });
  const w = cmCss(node.getAttributeNS(ODF.svg, 'width')), h = cmCss(node.getAttributeNS(ODF.svg, 'height'));
  if (w) div.style.width = w;
  if (h) div.style.height = h;
  if (tf?.rot) { div.style.transformOrigin = 'top left'; div.style.transform = `rotate(${tf.rot}deg)`; }
  return div;
}

// Estilo de una forma: el de presentación (marcadores) o el gráfico
const odpStyle = node => node.getAttributeNS(PRESENTATION, 'style-name')
  ? ['presentation', node.getAttributeNS(PRESENTATION, 'style-name')]
  : ['graphic', node.getAttributeNS(D, 'style-name')];

async function odpBox(ctx, node, { placeholder }) {
  const div = odpPlace(el('div', 'pres-shape'), node);
  const [family, name] = odpStyle(node);
  const g = graphicProps(ctx, family, name);
  const fill = await odpFillCss(ctx, g);
  if (fill) Object.assign(div.style, fill);
  if (g.stroke && g.stroke !== 'none') {
    div.style.border = `${Math.max(0.75, (toCm(g['stroke-width']) ?? 0) * 72 / 2.54)}pt solid ${g['stroke-color'] ?? '#3465a4'}`;
  }
  for (const side of ['top', 'bottom', 'left', 'right']) {
    const v = cmCss(g[`padding-${side}`]);
    if (v) div.style[`padding${side[0].toUpperCase()}${side.slice(1)}`] = v;
  }
  div.style.display = 'flex';
  div.style.flexDirection = 'column';
  div.style.justifyContent = { middle: 'center', bottom: 'flex-end' }[g['textarea-vertical-align']] ?? 'flex-start';
  // El texto, con la letra del estilo de la forma
  applyCss(div, styleCss(ctx, family, name));
  const textStyle = node.getAttributeNS(D, 'text-style-name');
  if (textStyle) applyCss(div, styleCss(ctx, 'paragraph', textStyle));
  div.dataset.placeholder = placeholder ? '1' : '';
  return { div, hasLook: !!fill || div.style.border !== '' };
}

// Una forma con un trazado propio sencillo (solo coordenadas, sin fórmulas), como
// las curvas de las plantillas de Impress: se recorta con ese trazado. Las demás se
// quedan en rectángulo.
let clipIds = 0;
function clipToPath(ctx, div, geo) {
  const path = geo.getAttributeNS(D, 'enhanced-path');
  if (!path || !/^[MLCQZNF\s\d.,-]+$/.test(path)) return;
  const vb = (geo.getAttributeNS(ODF.svg, 'viewBox') || '0 0 21600 21600').split(/\s+/).map(Number);
  const [x0, y0, w, h] = vb.length === 4 && vb[2] && vb[3] ? vb : [0, 0, 21600, 21600];
  const mx = geo.getAttributeNS(D, 'mirror-horizontal') === 'true';
  const my = geo.getAttributeNS(D, 'mirror-vertical') === 'true';
  // Coordenadas en fracciones de la forma (objectBoundingBox), con los espejos
  let xy = 0;
  const d = path.replace(/[NF]/g, '').replace(/-?[\d.]+/g, v => {
    const isX = xy++ % 2 === 0;
    const f = isX ? (Number(v) - x0) / w : (Number(v) - y0) / h;
    return String(+((isX ? mx : my) ? 1 - f : f).toFixed(5));
  });
  if (!ctx.clipDefs) return;
  const svgNS = 'http://www.w3.org/2000/svg';
  const clip = document.createElementNS(svgNS, 'clipPath');
  const id = `mdx-clip-${++clipIds}`;
  clip.setAttribute('id', id);
  clip.setAttribute('clipPathUnits', 'objectBoundingBox');
  const p = document.createElementNS(svgNS, 'path');
  p.setAttribute('d', d);
  clip.appendChild(p);
  ctx.clipDefs.appendChild(clip);
  div.style.clipPath = `url(#${id})`;
  div.style.border = 'none';
}

async function renderOdpNode(ctx, node, out) {
  if (node.namespaceURI !== D) return;
  const placeholder = node.getAttributeNS(PRESENTATION, 'placeholder') === 'true';
  switch (node.localName) {
    case 'frame': {
      const image = childrenNS(node, D, 'image')[0];
      if (image) {
        const found = await imageBytes(ctx.zip, image);
        if (!found) return;
        const img = odpPlace(el('img'), node);
        img.src = dataUri(found.bytes, mimeOf(found.bytes, image.getAttributeNS(D, 'mime-type')));
        img.alt = '';
        const index = ctx.frameIndex.get(node);
        if (index != null) img.className = `mdx-eq mdx-eq-${index}`;
        out.appendChild(img);
        return;
      }
      const { div, hasLook } = await odpBox(ctx, node, { placeholder });
      const textBox = childrenNS(node, D, 'text-box')[0];
      if (textBox && !placeholder && textBox.textContent.trim()) await renderChildren(ctx, textBox, div);
      if (hasLook || div.childNodes.length) out.appendChild(div);
      return;
    }
    case 'custom-shape':
    case 'rect':
    case 'ellipse': {
      const { div, hasLook } = await odpBox(ctx, node, { placeholder });
      const geo = childrenNS(node, D, 'enhanced-geometry')[0];
      const geometry = geo?.getAttributeNS(D, 'type');
      if (node.localName === 'ellipse' || geometry === 'ellipse') div.style.borderRadius = '50%';
      else if (geo) clipToPath(ctx, div, geo);
      if (node.textContent.trim()) {
        const text = el('div');
        for (const c of Array.from(node.childNodes)) {
          if (c.namespaceURI === ODF.text) await renderChildren(ctx, { childNodes: [c] }, text);
        }
        div.style.textAlign = div.style.textAlign || 'center';
        div.appendChild(text);
      }
      if (hasLook || div.childNodes.length) out.appendChild(div);
      return;
    }
    case 'line':
    case 'connector': {
      const x1 = toCm(node.getAttributeNS(ODF.svg, 'x1')), y1 = toCm(node.getAttributeNS(ODF.svg, 'y1'));
      const x2 = toCm(node.getAttributeNS(ODF.svg, 'x2')), y2 = toCm(node.getAttributeNS(ODF.svg, 'y2'));
      if ([x1, y1, x2, y2].some(v => v == null)) return;
      const [family, name] = odpStyle(node);
      const g = graphicProps(ctx, family, name);
      if (g.stroke === 'none') return;
      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      Object.assign(svg.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' });
      const l = document.createElementNS(svgNS, 'line');
      for (const [k, v] of [['x1', x1], ['y1', y1], ['x2', x2], ['y2', y2]]) l.setAttribute(k, `${v}cm`);
      l.setAttribute('stroke', g['stroke-color'] ?? '#3465a4');
      l.setAttribute('stroke-width', `${Math.max(0.75, (toCm(g['stroke-width']) ?? 0) * 72 / 2.54)}pt`);
      svg.appendChild(l);
      out.appendChild(svg);
      return;
    }
    case 'g':
      for (const c of Array.from(node.children)) await renderOdpNode(ctx, c, out);
      return;
  }
}

/** Pinta un .odp para el visor. -> los nodos (un envoltorio con las diapositivas). */
export async function renderOdpForViewer(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const content = parseXml(await zip.file('content.xml').async('string'));
  const stylesEntry = zip.file('styles.xml');
  const stylesDoc = stylesEntry ? parseXml(await stylesEntry.async('string')) : null;
  const byName = (tag) => new Map((stylesDoc ? findAll(stylesDoc.documentElement, D, tag) : [])
    .map(e => [e.getAttributeNS(D, 'name'), e]));
  const ctx = {
    zip,
    ...collectStyles([stylesDoc, content]),
    cache: new Map(),
    frameIndex: new Map(odpFrames(content).map((f, i) => [f, i])),
    paraIndex: new Map(),
    fallbackFont: 'sans-serif',     // en las presentaciones, casi siempre letra sin serifa
    fillImages: byName('fill-image'),
    gradients: byName('gradient'),
  };

  const slides = [];
  const pages = odpPages(content);
  for (let s = 0; s < pages.length; s++) {
    const page = pages[s];
    const size = odpPageSize(stylesDoc, page);
    const section = slideSection(`${size.width}cm`, `${size.height}cm`, size.width * 96 / 2.54, s);
    // Los recortes de las formas con trazado propio (clipToPath)
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    defs.setAttribute('width', '0');
    defs.setAttribute('height', '0');
    defs.style.position = 'absolute';
    section.appendChild(defs);
    ctx.clipDefs = defs;
    // Fondo: el de la diapositiva o, si no tiene, el de su patrón
    const own = graphicProps(ctx, 'drawing-page', page.getAttributeNS(D, 'style-name'));
    const fromMaster = graphicProps(ctx, 'drawing-page', size.master?.getAttributeNS(D, 'style-name'));
    const bg = (own.fill && own.fill !== 'none' ? await odpFillCss(ctx, own) : null) ?? await odpFillCss(ctx, fromMaster);
    section.style.background = '#ffffff';
    if (bg) Object.assign(section.style, bg, { opacity: '' });
    // Lo que el patrón dibuja en todas (salvo sus marcadores), si la diapositiva lo enseña
    if (size.master && own['background-objects-visible'] !== 'false') {
      for (const c of Array.from(size.master.children)) {
        if (!c.getAttributeNS(PRESENTATION, 'class')) await renderOdpNode(ctx, c, section);
      }
    }
    for (const c of Array.from(page.children)) await renderOdpNode(ctx, c, section);
    slides.push(section);
  }
  return wrap(slides);
}
