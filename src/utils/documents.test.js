import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import JSZip from 'jszip';
import { convertDocx } from './docxInject';
import { revertDocx } from './docxRevert';
import { convertOdt } from './odtInject';
import { revertOdt } from './odtRevert';
import { buildExportSvg } from './svgUtils';
import { parseSvgForLatex } from './svgLoader';

// Conversión completa de los documentos de ejemplo, expresiones → SVG → expresiones,
// sin MathJax: el render se inyecta, así que basta uno falso que genere el mismo
// SVG con metadatos que el de verdad y falle con las llaves desparejadas.

// vitest se ejecuta desde la raíz del proyecto
const ejemplo = name => readFileSync(resolve(process.cwd(), 'ejemplos', name));

function fakeRender({ source, mode, fontSize, name }) {
  const depth = [...source.replace(/\\[{}]/g, '')].reduce(
    (d, c) => d + (c === '{') - (c === '}'), 0);
  if (mode === 'tex' && depth !== 0) throw new Error('Missing close brace');

  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('viewBox', '0 -750 2000 1000');
  return {
    // jsdom duplica el xmlns al serializar (el navegador no): se quita el repetido
    svg: buildExportSvg(el, source, fontSize, mode, '', String(name))
      .replace(/ xmlns="http:\/\/www\.w3\.org\/2000\/svg"(?=[^>]* xmlns="http:\/\/www\.w3\.org\/2000\/svg")/, ''),
    png: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    widthPt: 24, heightPt: 12, depthPt: 3,
  };
}

// Texto de cada párrafo, para comparar el documento antes y después
async function paragraphs(buffer, format) {
  const zip = await JSZip.loadAsync(buffer);
  const part = format === 'docx' ? 'word/document.xml' : 'content.xml';
  const doc = new DOMParser().parseFromString(await zip.file(part).async('string'), 'application/xml');

  if (format === 'docx') {
    return Array.from(doc.getElementsByTagName('w:p'), p =>
      Array.from(p.getElementsByTagName('w:t'), t => t.textContent).join(''));
  }
  const text = node => Array.from(node.childNodes, n => {
    if (n.nodeType === 3) return n.nodeValue;
    if (n.nodeName === 'text:s') return ' '.repeat(Number(n.getAttribute('text:c') || 1));
    if (n.nodeName === 'text:tab') return '\t';
    if (n.nodeName === 'office:annotation') return '';
    return text(n);
  }).join('');
  return Array.from(doc.getElementsByTagName('*'))
    .filter(n => n.nodeName === 'text:p' || n.nodeName === 'text:h')
    .filter(n => !n.closest?.('office\\:annotation') && n.parentNode.nodeName !== 'office:annotation')
    .map(text);
}

const FORMATS = [
  { format: 'docx', file: 'Ejemplo_word_code.docx',        convert: convertDocx, revert: revertDocx },
  { format: 'odt',  file: 'Ejemplo_libreoffice_code.odt', convert: convertOdt,  revert: revertOdt  },
];

describe.each(FORMATS)('$format: ida y vuelta', ({ format, file, convert, revert }) => {
  it('convierte las expresiones buenas, deja la errónea y vuelve al texto original', async () => {
    const original = ejemplo(file);
    const ida = await convert(original, { render: fakeRender, outputType: 'nodebuffer' });

    // 6 expresiones: 5 se convierten y la de las llaves desparejadas se queda
    expect(ida.results).toHaveLength(6);
    expect(ida.converted).toBe(5);
    expect(ida.failed).toBe(1);
    expect(ida.results.find(r => !r.ok).error).toBe('Missing close brace');

    // Modo y display de cada una, y la etiqueta [4] escrita a mano como nombre
    expect(ida.results.map(r => [r.mode, r.display])).toEqual([
      ['tex', true], ['asciimath', true], ['tex', false],
      ['tex', true], ['asciimath', false], ['asciimath', true],
    ]);
    expect(ida.results.at(-1).name).toBe('4');

    // Ya no queda ningún delimitador salvo el de la expresión que falló
    const convertidos = (await paragraphs(ida.blob, format)).join('\n');
    expect(convertidos.match(/\$\$/g)).toHaveLength(2);

    // Cada SVG lleva dentro su código
    const zip = await JSZip.loadAsync(ida.blob);
    const svgs = Object.keys(zip.files).filter(p => p.endsWith('.svg'));
    expect(svgs).toHaveLength(5);
    const fuentes = await Promise.all(svgs.map(async p => parseSvgForLatex(await zip.file(p).async('string')).formula));
    expect(fuentes).toContain('a_{ps} = 0.8^{n_s}');

    // Y la vuelta deja el texto como estaba, carácter a carácter
    const vuelta = await revert(ida.blob, { outputType: 'nodebuffer' });
    expect(vuelta.restored).toBe(5);
    expect(await paragraphs(vuelta.blob, format)).toEqual(await paragraphs(original, format));
  });

  it('no genera documento si no hay nada que convertir', async () => {
    const ida = await convert(ejemplo(file), { render: fakeRender, outputType: 'nodebuffer' });
    const vuelta = await revert(ida.blob, { outputType: 'nodebuffer' });
    const otraVez = await revert(vuelta.blob, { outputType: 'nodebuffer' });
    expect(otraVez.blob).toBeNull();
  });
});

describe('docx: comentario de error', () => {
  it('ancla un comentario de Word con el mensaje a la expresión que falla', async () => {
    const ida = await convertDocx(ejemplo('Ejemplo_word_code.docx'), { render: fakeRender, outputType: 'nodebuffer' });
    const zip = await JSZip.loadAsync(ida.blob);
    const comments = await zip.file('word/comments.xml').async('string');
    expect(comments).toContain('Error de LaTeX: Missing close brace');
    const types = await zip.file('[Content_Types].xml').async('string');
    expect(types).toContain('/word/comments.xml');
  });
});
