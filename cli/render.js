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

// The same configuration as index.html (minus the paths: Node finds MathJax and
// its fonts in node_modules).
function mathjaxConfig(font) {
  return {
    loader: { load: ['input/tex', 'input/asciimath', 'output/svg'] },
    tex: { inlineMath: [['$', '$']], displayMath: [['$$', '$$']] },
    svg: { fontCache: 'local', scale: 1.1, linebreaks: { inline: false } },
    ...(font ? { output: { font } } : {}),
    startup: { typeset: false },
  };
}

// MathJax can only be set up once per process, and with a single font.
let started = null;
function startMathJax(font) {
  if (!started) {
    started = (async () => {
      const { default: MathJax } = await import('mathjax');
      return { MJ: await MathJax.init(mathjaxConfig(font)), font };
    })();
  }
  return started;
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
  const { MJ, font: active } = await startMathJax(font);
  if (active !== font) throw new Error(`MathJax ya está iniciado con la fuente ${active || 'por defecto'}`);
  const adaptor = MJ.startup.adaptor;

  return makeRenderer({
    font,
    async typeset(source, mode, display) {
      const fn = mode === 'asciimath' ? MJ.asciimath2svgPromise : MJ.tex2svgPromise;
      const node = await fn.call(MJ, source, { display });
      const holder = window.document.createElement('div');
      holder.innerHTML = adaptor.outerHTML(node);
      return holder.firstElementChild;
    },
    png: (svg, source) => equationPng(svg, source, 3, rasterize),
  });
}
