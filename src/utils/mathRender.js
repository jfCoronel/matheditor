import { buildExportSvg, equationPng } from './svgUtils.js';
import { AppError } from './appError.js';

// MathJax never rejects on a bad expression, and it signals the two failure kinds
// differently. Both are read off the serialized SVG so the exact same rules can be
// exercised outside a browser.
//
//   1. Syntax errors produce an <merror> node carrying data-mjx-error with the
//      real message ("Missing close brace", "Missing \end{matrix}").
//   2. An unknown command is NOT an error: the noundefined extension typesets the
//      macro name in red and carries on, so '\fracc{1}{2}' would otherwise reach
//      the document as a perfectly valid SVG with red text in it.
export function detectError(svgHtml) {
  const explicit = /data-mjx-error="([^"]*)"/.exec(svgHtml);
  if (explicit) return unescapeAttr(explicit[1]);

  for (const [tag] of svgHtml.matchAll(/<g\b[^>]*>/g)) {
    if (!tag.includes('data-mml-node="mtext"') || !/\bfill="red"/.test(tag)) continue;
    // A red mtext whose LaTeX is a bare control sequence is noundefined's doing;
    // deliberately red text (\textcolor{red}{...}) never looks like that.
    const macro = /data-latex="(\\[a-zA-Z]+)"/.exec(tag);
    if (macro) return `Comando desconocido: ${unescapeAttr(macro[1])}`;
  }
  return null;
}

const unescapeAttr = s => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

// MathJax viewBox units are 1/1000 em, so point sizes follow from the font size
// with no font metrics involved. The baseline sits at y = 0, which makes the part
// hanging below it exactly minY + height — and that is what an inline image has
// to be lowered by. Taking it from the viewBox avoids the ex-to-em ratio that the
// declared vertical-align would otherwise force us to guess (it is ~0.442, not
// the 0.5 everyone assumes, a 13% error on every inline equation).
export function geometry(viewBox, fontSize) {
  const [, y, w, h] = String(viewBox).trim().split(/[\s,]+/).map(Number);
  if ([y, w, h].some(n => !Number.isFinite(n))) {
    return { widthPt: fontSize, heightPt: fontSize, depthPt: 0 };
  }
  return {
    widthPt:  w / 1000 * fontSize,
    heightPt: h / 1000 * fontSize,
    depthPt:  Math.max(0, (y + h) / 1000 * fontSize),
  };
}

/**
 * Builds the `render` function that convertDocx injects. Kept apart from the
 * OOXML code so the injector can be exercised without MathJax or a canvas.
 *
 * The typesetting and the PNG are injected too, so the same rules run in the
 * browser and in Node (cli/):
 *   typeset(source, mode, display) -> the mjx-container element MathJax returns
 *   png(svgString, source)         -> Blob of the PNG with its metadata
 */
export function makeRenderer({ typeset, png = equationPng, font = '' }) {
  return async function render({ source, mode, display, fontSize, name }) {
    const container = await typeset(source, mode, display);
    // Only the <svg> elements hanging DIRECTLY off mjx-container are pieces of a
    // line-broken expression — MathJax separates those with <mjx-break>. Nested
    // ones are something else entirely: a stretchy delimiter ('\left( … \right)')
    // is drawn as an <svg> inside the main <svg>, and in display mode there can be
    // several. Counting descendants instead of children flagged perfectly whole
    // equations as broken, and only in display, which is where delimiters grow.
    const pieces = Array.from(container.children).filter(el => el.tagName.toLowerCase() === 'svg');
    if (!pieces.length) throw new AppError('mathjax-no-svg');
    // Keeping the first piece would silently drop the rest of the equation.
    if (pieces.length > 1) {
      throw new AppError('mathjax-split');
    }
    const svgEl = pieces[0];

    const error = detectError(svgEl.outerHTML);
    if (error) throw new Error(error);

    // El estilo queda en los metadatos: al volver a abrir una ecuación en línea del
    // documento (en la web o con la línea de comandos), sigue siendo en línea
    const svg = buildExportSvg(svgEl, source, fontSize, mode, font, String(name), { display });
    const pngBlob = await png(svg, source);

    return {
      svg,
      png: new Uint8Array(await pngBlob.arrayBuffer()),
      ...geometry(svgEl.getAttribute('viewBox'), fontSize),
    };
  };
}

/** The renderer of the web app: the MathJax loaded in the page and a canvas. */
export function createMathRenderer({ font = '' } = {}) {
  return makeRenderer({
    font,
    typeset(source, mode, display) {
      const mj = window.MathJax;
      const fn = mode === 'asciimath' ? mj?.asciimath2svgPromise : mj?.tex2svgPromise;
      if (!fn) throw new AppError('mathjax-not-ready');
      return fn.call(mj, source, { display });
    },
  });
}
