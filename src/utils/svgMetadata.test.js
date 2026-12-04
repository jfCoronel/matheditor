import { describe, it, expect } from 'vitest';
import { buildExportSvg as build, injectFilenameInSvg, encodeLatexId, svgForPasting } from './svgUtils';
import { parseSvgForLatex } from './svgLoader';
import { detectError, geometry, makeRenderer } from './mathRender';
import { outputName } from './docFile';

// Un <svg> como el que devuelve MathJax: viewBox en milésimas de em y currentColor
function mathJaxSvg(viewBox = '0 -750 2000 1000') {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('viewBox', viewBox);
  el.innerHTML = '<g fill="currentColor" stroke="currentColor"><path d="M0 0L10 10"/></g>';
  return el;
}

// jsdom serializa dos veces el xmlns que buildExportSvg pone con setAttribute (el
// navegador lo escribe una sola vez) y el XML resultante no se puede leer.
const buildExportSvg = (...args) =>
  build(...args).replace(/^(<svg\b[^>]*?) xmlns="http:\/\/www\.w3\.org\/2000\/svg"([^>]*?) xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, '$1 xmlns="http://www.w3.org/2000/svg"$2');

describe('metadatos del SVG exportado', () => {
  const formula = '\\frac{α}{2} < x & "y"';

  it('recupera fórmula, modo, tamaño, fuente y nombre', () => {
    const svg = buildExportSvg(mathJaxSvg(), formula, 14, 'tex', 'mathjax-stix2', 'Ecuación 1');
    expect(parseSvgForLatex(svg)).toEqual({
      formula, mode: 'tex', fontSize: 14, fontFamily: 'mathjax-stix2', fileName: null, name: 'Ecuación 1',
      color: null, display: null,
    });
  });

  it('recupera el color y el modo en línea, también solo desde el id', () => {
    const svg = buildExportSvg(mathJaxSvg(), 'x', 12, 'tex', '', '', { color: '#C0392B', display: false });
    expect(svg).toContain('fill="#C0392B"');
    expect(parseSvgForLatex(svg)).toMatchObject({ color: '#c0392b', display: false });
    const stripped = svg.replace(/<metadata>.*<\/metadata>/s, '');
    expect(parseSvgForLatex(stripped)).toMatchObject({ color: '#c0392b', display: false });
  });

  it('con los valores por defecto no añade nada nuevo al SVG', () => {
    const svg = buildExportSvg(mathJaxSvg(), 'x', 12, 'tex', '', '', { color: '#000000', display: true });
    expect(svg).toBe(buildExportSvg(mathJaxSvg(), 'x', 12));
    expect(svg).toContain('fill="black"');
    expect(svg).not.toMatch(/ color=| display=/);
  });

  it('lo recupera del id lxs2- cuando Word quita el <metadata>', () => {
    const svg = buildExportSvg(mathJaxSvg(), formula, 10, 'asciimath', '', 'n');
    const stripped = svg.replace(/<metadata>.*<\/metadata>/s, '');
    expect(stripped).not.toContain('latex-source');
    expect(parseSvgForLatex(stripped)).toMatchObject({
      formula, mode: 'asciimath', fontSize: 10, fontFamily: null, name: 'n',
    });
  });

  it('pone el tamaño en pt y cambia currentColor por negro', () => {
    const svg = buildExportSvg(mathJaxSvg('0 -750 2000 1000'), 'x', 12);
    expect(svg).toContain('width="24.000pt"');
    expect(svg).toContain('height="12.000pt"');
    expect(svg).not.toContain('currentColor');
  });

  it('injectFilenameInSvg escribe el nombre de archivo en los dos sitios', () => {
    const svg = injectFilenameInSvg(buildExportSvg(mathJaxSvg(), 'x', 12), 'eq_ñ.svg');
    expect(parseSvgForLatex(svg).fileName).toBe('eq_ñ.svg');
    const stripped = svg.replace(/<metadata>.*<\/metadata>/s, '');
    expect(parseSvgForLatex(stripped).fileName).toBe('eq_ñ.svg');
  });

  it('sigue leyendo los formatos antiguos lxs-tex- y lxs-asc-', () => {
    const wrap = id => `<svg xmlns="http://www.w3.org/2000/svg" id="${id}"/>`;
    expect(parseSvgForLatex(wrap(encodeLatexId('a^2', 'tex')))).toMatchObject({ formula: 'a^2', mode: 'tex' });
    expect(parseSvgForLatex(wrap(encodeLatexId('a/2', 'asciimath')))).toMatchObject({ formula: 'a/2', mode: 'asciimath' });
  });

  it('devuelve null si el SVG no es nuestro', () => {
    expect(parseSvgForLatex('<svg xmlns="http://www.w3.org/2000/svg"><path/></svg>')).toBeNull();
  });
});

describe('detectError', () => {
  it('lee el mensaje de un merror', () => {
    expect(detectError('<g data-mml-node="merror" data-mjx-error="Missing close brace">')).toBe('Missing close brace');
  });

  it('detecta un comando desconocido pintado en rojo', () => {
    const svg = '<g data-mml-node="mtext" fill="red" stroke="red" data-latex="\\fracc">';
    expect(detectError(svg)).toBe('Comando desconocido: \\fracc');
  });

  it('no confunde un \\textcolor{red} con un error', () => {
    const svg = '<g data-mml-node="mtext" fill="red" data-latex="\\textcolor{red}{hola}">';
    expect(detectError(svg)).toBeNull();
  });
});

describe('geometry', () => {
  it('pasa el viewBox a puntos y calcula lo que cuelga bajo la línea base', () => {
    expect(geometry('0 -750 2000 1000', 12)).toEqual({ widthPt: 24, heightPt: 12, depthPt: 3 });
  });

  it('no baja la imagen si nada cuelga bajo la línea base', () => {
    expect(geometry('0 -1000 500 800', 10).depthPt).toBe(0);
  });

  it('tiene un valor de reserva para un viewBox roto', () => {
    expect(geometry('roto', 12)).toEqual({ widthPt: 12, heightPt: 12, depthPt: 0 });
  });
});

describe('outputName', () => {
  it('añade el sufijo y sustituye uno anterior en lugar de acumularlo', () => {
    expect(outputName('tema.1.docx', '_svg')).toBe('tema.1_svg.docx');
    expect(outputName('tema_svg.docx', '_code')).toBe('tema_code.docx');
    expect(outputName('tema_code.odt', '_svg')).toBe('tema_svg.odt');
  });
});

describe('svgForPasting', () => {
  // Estructura de MathJax con fontCache 'local': glifos en <defs>, reutilizados con <use>
  const mj = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ' +
    'width="99.481pt" height="29.183pt" viewBox="0 -1520 8290 2432" id="lxs2-abc">' +
    '<defs><path id="G1" d="M1 1L2 2"/><path id="G2" d="M3 3L4 4"/></defs>' +
    '<g stroke="black" fill="#c0392b" transform="scale(1,-1)">' +
    '<g transform="translate(10,0)"><use xlink:href="#G1"/></g>' +
    '<use xlink:href="#G2" x="5" y="6" transform="scale(0.7)"/>' +
    '<use xlink:href="#G1"/>' +
    '</g></svg>';
  const parse = s => new DOMParser().parseFromString(s, 'image/svg+xml');

  it('cambia cada <use> por su trazo, con el color heredado y sus transformaciones', () => {
    const doc = parse(svgForPasting(mj));
    expect(doc.getElementsByTagName('use')).toHaveLength(0);
    expect(doc.getElementsByTagName('defs')).toHaveLength(0);
    const paths = Array.from(doc.getElementsByTagName('path'), p => ({
      d: p.getAttribute('d'), fill: p.getAttribute('fill'), transform: p.getAttribute('transform'),
    }));
    expect(paths).toEqual([
      { d: 'M1 1L2 2', fill: '#c0392b', transform: null },
      { d: 'M3 3L4 4', fill: '#c0392b', transform: 'translate(5,6) scale(0.7)' },
      { d: 'M1 1L2 2', fill: '#c0392b', transform: null },
    ]);
  });

  it('deja el tamaño en puntos sin unidades y conserva el id con los metadatos', () => {
    const root = parse(svgForPasting(mj)).documentElement;
    expect(root.getAttribute('width')).toBe('99.481');
    expect(root.getAttribute('height')).toBe('29.183');
    expect(root.getAttribute('id')).toBe('lxs2-abc');
  });
});

describe('makeRenderer', () => {
  // MathJax y el PNG se sustituyen: lo que se prueba es lo que hace el renderer con ellos
  const container = () => {
    const c = document.createElement('mjx-container');
    c.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -750 2000 1000"><g fill="currentColor"></g></svg>';
    return c;
  };
  const render = makeRenderer({
    typeset: async () => container(),
    png: async () => new Blob([new Uint8Array([1, 2, 3])]),
  });

  it('guarda en los metadatos si la ecuación va en línea', async () => {
    const inline = await render({ source: 'x^2', mode: 'tex', display: false, fontSize: 12, name: '3' });
    expect(parseSvgForLatex(inline.svg)).toMatchObject({ formula: 'x^2', display: false, name: '3' });
    const block = await render({ source: 'x^2', mode: 'tex', display: true, fontSize: 12, name: '4' });
    expect(parseSvgForLatex(block.svg).display).not.toBe(false);
  });

  it('da el tamaño en puntos y el PNG', async () => {
    const out = await render({ source: 'x', mode: 'tex', display: true, fontSize: 10, name: '' });
    expect(out).toMatchObject({ widthPt: 20, heightPt: 10, depthPt: 2.5 });
    expect(Array.from(out.png)).toEqual([1, 2, 3]);
  });
});
