// The web app's renderer, in Node: same MathJax configuration, same SVG with
// its metadata and same PNG, so a document converted here is indistinguishable
// from one converted in the browser (and can be edited there afterwards).
//
//   - The DOM pieces the shared modules use (DOMParser, XMLSerializer,
//     document.createElementNS) come from jsdom.
//   - MathJax runs with its own Node entry point and hands back HTML, which is
//     parsed with jsdom so makeRenderer() gets the same mjx-container as in the
//     browser.
//   - The PNG is drawn with resvg instead of a canvas.

import { JSDOM } from 'jsdom';
import { Resvg } from '@resvg/resvg-js';

const { window } = new JSDOM('<!DOCTYPE html><html><body></body></html>');
globalThis.DOMParser     ??= window.DOMParser;
globalThis.XMLSerializer ??= window.XMLSerializer;
globalThis.document      ??= window.document;

// After the globals: the shared modules read them when they run, not when they load,
// but keeping the order makes that irrelevant.
const { makeRenderer } = await import('../src/utils/mathRender.js');
const { equationPng }  = await import('../src/utils/svgUtils.js');
const { setMathJaxFont } = await import('../src/utils/mathjaxFont.js');
const { AppError } = await import('../src/utils/appError.js');

// The same configuration as index.html (minus the paths: Node finds MathJax and
// its fonts in node_modules). It starts with the default font; others are switched
// to on demand, as the web app does (setMathJaxFont).
const MATHJAX_CONFIG = {
  loader: { load: ['input/tex', 'input/asciimath', 'output/svg'] },
  tex: { inlineMath: [['$', '$']], displayMath: [['$$', '$$']] },
  svg: { fontCache: 'local', scale: 1.1, linebreaks: { inline: false } },
  startup: { typeset: false },
};

// MathJax can only be set up once per process
let started = null;
const startMathJax = () => (started ??= (async () => {
  const { default: MathJax } = await import('mathjax');
  return MathJax.init(MATHJAX_CONFIG);
})());

// One equation at a time: switching the font and typesetting have to go together,
// or two requests with different fonts (the MCP server) would mix them up.
let activeFont = '';
let queue = Promise.resolve();
function exclusive(task) {
  const run = queue.then(task, task);
  queue = run.catch(() => {});
  return run;
}

async function rasterize(svgString, scale) {
  const png = new Resvg(svgString, {
    fitTo: { mode: 'zoom', value: scale },
    background: 'white',
    // MathJax draws every glyph as a path; only characters missing from its font come
    // out as <text>, and loading the system fonts is slow, so only then
    font: { loadSystemFonts: svgString.includes('<text') },
  }).render().asPng();
  return new Blob([png], { type: 'image/png' });
}

/** The `render` function that the document modules expect. */
export async function createNodeRenderer({ font = '' } = {}) {
  const MJ = await startMathJax();
  const adaptor = MJ.startup.adaptor;

  return makeRenderer({
    font,
    typeset: (source, mode, display) => exclusive(async () => {
      if (font !== activeFont) {
        try {
          await setMathJaxFont(font, MJ);
        } catch (e) {
          // Las fuentes que no son la de por defecto son opcionales en el paquete de npm
          if (/Cannot find (package|module)|Can't load/.test(e.message)) {
            const short = font.replace(/^mathjax-/, '');
            throw new AppError('font-missing', { font: short, pkg: `@mathjax/mathjax-${short}-font` });
          }
          throw e;
        }
        activeFont = font;
      }
      const fn = mode === 'asciimath' ? MJ.asciimath2svgPromise : MJ.tex2svgPromise;
      const node = await fn.call(MJ, source, { display });
      const holder = window.document.createElement('div');
      holder.innerHTML = adaptor.outerHTML(node);
      return holder.firstElementChild;
    }),
    png: (svg, source) => equationPng(svg, source, 3, rasterize),
  });
}
