import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import JSZip from 'jszip';
import { convertDocx } from './docxInject';
import { convertOdt } from './odtInject';
import { renderOdtForViewer } from './odtViewer';
import { listDocEquations, updateDocEquation, tagDocxForViewer, insertDocEquation, docxParagraphs, odtParagraphs } from './docEdit';
import { parseXml } from './xmlUtils';
import { renderDocxForViewer } from './docViewer';
import { fakeRender, pngWith } from './testHelpers';

const ejemplo = name => readFileSync(resolve(process.cwd(), 'ejemplos', name));

// Posiciones de las imágenes pintadas por el visor, en orden
async function paintedIndices(bytes, render = renderDocxForViewer) {
  const host = document.createElement('div');
  host.append(...await render(bytes));
  return [...host.querySelectorAll('img.mdx-eq')].map(img => Number(/mdx-eq-(\d+)/.exec(img.className)[1]));
}

// Posiciones de los párrafos pintados, sin repetir (un párrafo puede partirse entre páginas)
async function paintedParagraphs(bytes, render = renderDocxForViewer) {
  const host = document.createElement('div');
  host.append(...await render(bytes));
  return [...new Set([...host.querySelectorAll('.mdx-p')].map(p => Number(/mdx-p-(\d+)/.exec(p.className)[1])))];
}

describe('visor: párrafos para colocar una ecuación nueva', () => {
  it('docx: cada párrafo lleva su posición', async () => {
    const doc = (await convertDocx(ejemplo('Ejemplo_word_code.docx'), { render: fakeRender, outputType: 'uint8array' })).blob;
    const n = docxParagraphs(parseXml(await (await JSZip.loadAsync(doc)).file('word/document.xml').async('string'))).length;
    expect(await paintedParagraphs(doc)).toEqual([...Array(n).keys()]);
  });

  it('odt: igual', async () => {
    const doc = (await convertOdt(ejemplo('Ejemplo_libreoffice_code.odt'), { render: fakeRender, outputType: 'uint8array' })).blob;
    const n = odtParagraphs(parseXml(await (await JSZip.loadAsync(doc)).file('content.xml').async('string'))).length;
    expect(await paintedParagraphs(doc, renderOdtForViewer)).toEqual([...Array(n).keys()]);
  });

  it('docx: la ecuación insertada se pinta con su posición', async () => {
    const doc = (await convertDocx(ejemplo('Ejemplo_word_code.docx'), { render: fakeRender, outputType: 'uint8array' })).blob;
    const { bytes } = await insertDocEquation(doc, 'docx', { paragraph: 2, after: false }, {
      ...fakeRender({ source: 'z', mode: 'tex', fontSize: 12 }),
      png: pngWith({}), widthPt: 10, heightPt: 10, depthPt: 2, source: 'z', name: '',
    });
    expect(await paintedIndices(bytes)).toEqual((await listDocEquations(bytes, 'docx')).map(e => e.index));
  });
});

describe('visor del documento', () => {
  it('cada imagen apunta a su ecuación por una relación propia', async () => {
    const doc = (await convertDocx(ejemplo('Ejemplo_word_code.docx'), { render: fakeRender, outputType: 'uint8array' })).blob;
    const zip = await JSZip.loadAsync(await tagDocxForViewer(doc));
    const xml  = await zip.file('word/document.xml').async('string');
    const rels = await zip.file('word/_rels/document.xml.rels').async('string');
    const eqs  = await listDocEquations(doc, 'docx');
    for (const e of eqs) {
      expect(xml).toContain(`r:embed="mdxv${e.index}"`);
      expect(rels).toContain(`Id="mdxv${e.index}"`);
    }
  });

  it('pinta las ecuaciones marcadas con la misma posición que la lista', async () => {
    const doc = (await convertDocx(ejemplo('Ejemplo_word_code.docx'), { render: fakeRender, outputType: 'uint8array' })).blob;
    const eqs = await listDocEquations(doc, 'docx');
    expect(await paintedIndices(doc)).toEqual(eqs.map(e => e.index));
  });

  it('dos ecuaciones iguales que comparten imagen siguen siendo dos', async () => {
    const doc = (await convertDocx(ejemplo('Ejemplo_word_code.docx'), { render: fakeRender, outputType: 'uint8array' })).blob;
    const eqs = await listDocEquations(doc, 'docx');
    // La segunda pasa a ser igual que la primera, con la misma imagen que ella
    const zip = await JSZip.loadAsync(doc);
    let xml = await zip.file('word/document.xml').async('string');
    const embeds = [...xml.matchAll(/r:embed="(rId\d+)"/g)].map(m => m[1]);
    xml = xml.replace(`r:embed="${embeds[1]}"`, `r:embed="${embeds[0]}"`);
    zip.file('word/document.xml', xml);
    const shared = await zip.generateAsync({ type: 'uint8array' });
    expect(await paintedIndices(shared)).toEqual(eqs.map(e => e.index));
  });

  it('tras editar una ecuación el visor sigue cuadrando', async () => {
    const doc = (await convertDocx(ejemplo('Ejemplo_word_code.docx'), { render: fakeRender, outputType: 'uint8array' })).blob;
    const eqs = await listDocEquations(doc, 'docx');
    const out = await updateDocEquation(doc, 'docx', eqs[2].index, {
      ...fakeRender({ source: 'z', mode: 'tex', fontSize: 12 }),
      png: pngWith({}), widthPt: 10, heightPt: 10, depthPt: 2, source: 'z',
    });
    expect(await paintedIndices(out)).toEqual((await listDocEquations(out, 'docx')).map(e => e.index));
  });

  it('odt: pinta el texto y las ecuaciones con la misma posición que la lista', async () => {
    const doc = (await convertOdt(ejemplo('Ejemplo_libreoffice_code.odt'), { render: fakeRender, outputType: 'uint8array' })).blob;
    const eqs = await listDocEquations(doc, 'odt');
    expect(eqs.length).toBeGreaterThan(1);
    expect(await paintedIndices(doc, renderOdtForViewer)).toEqual(eqs.map(e => e.index));

    const host = document.createElement('div');
    host.append(...await renderOdtForViewer(doc));
    expect(host.querySelector('h1')?.textContent).toContain('Ejemplo');
    expect(host.querySelector('img.mdx-eq').src).toMatch(/^data:image\/svg\+xml;base64,/);
  });

  it('odt: tras editar una ecuación sigue cuadrando', async () => {
    const doc = (await convertOdt(ejemplo('Ejemplo_libreoffice_code.odt'), { render: fakeRender, outputType: 'uint8array' })).blob;
    const eqs = await listDocEquations(doc, 'odt');
    const out = await updateDocEquation(doc, 'odt', eqs[1].index, {
      ...fakeRender({ source: 'z', mode: 'tex', fontSize: 12 }),
      png: pngWith({}), widthPt: 10, heightPt: 10, depthPt: 2, source: 'z',
    });
    expect(await paintedIndices(out, renderOdtForViewer)).toEqual((await listDocEquations(out, 'odt')).map(e => e.index));
  });

  it('odt: corta las páginas por las marcas de Writer, también a mitad de párrafo', async () => {
    const doc = (await convertOdt(ejemplo('Ejemplo_libreoffice_code.odt'), { render: fakeRender, outputType: 'uint8array' })).blob;
    const eqs = await listDocEquations(doc, 'odt');
    const zip = await JSZip.loadAsync(doc);
    let xml = await zip.file('content.xml').async('string');
    const ps = [...xml.matchAll(/<text:p\b[^>]*>(?=[^<]*<text:span)/g)];
    // Una marca entre párrafos y otra dentro de un párrafo, tras su primer elemento
    xml = xml.slice(0, ps[2].index) + '<text:soft-page-break/>' + xml.slice(ps[2].index);
    xml = xml.replace(/(<text:p\b[^>]*><text:span[^>]*>[^<]*<\/text:span>)(?=[\s\S]*$)/, '$1<text:soft-page-break/>');
    zip.file('content.xml', xml);
    const marked = await zip.generateAsync({ type: 'uint8array' });

    const host = document.createElement('div');
    host.append(...await renderOdtForViewer(marked));
    expect(host.querySelectorAll('.odt-page').length).toBe(3);
    expect(host.querySelector('.odt-wrapper').dataset.marks).toBe('2');
    expect(host.querySelectorAll('.odt-break').length).toBe(0);
    expect([...host.querySelectorAll('img.mdx-eq')].map(i => Number(/mdx-eq-(\d+)/.exec(i.className)[1])))
      .toEqual(eqs.map(e => e.index));
  });

  it('odt: un salto manual justo después de una marca no deja una página vacía', async () => {
    const doc = (await convertOdt(ejemplo('Ejemplo_libreoffice_code.odt'), { render: fakeRender, outputType: 'uint8array' })).blob;
    const zip = await JSZip.loadAsync(doc);
    let xml = await zip.file('content.xml').async('string');
    xml = xml.replace('</office:automatic-styles>',
      '<style:style style:name="PB" style:family="paragraph"><style:paragraph-properties fo:break-before="page"/></style:style></office:automatic-styles>');
    const ps = [...xml.matchAll(/<text:p\b[^>]*>(?=[^<]*<text:span)/g)];
    const at = ps[3].index;
    xml = xml.slice(0, at) + '<text:soft-page-break/><text:p text:style-name="PB">Nueva</text:p>' + xml.slice(at);
    zip.file('content.xml', xml);
    const host = document.createElement('div');
    host.append(...await renderOdtForViewer(await zip.generateAsync({ type: 'uint8array' })));
    const pages = [...host.querySelectorAll('.odt-page')];
    expect(pages.length).toBe(2);
    expect(pages[1].firstElementChild.textContent).toBe('Nueva');
  });

  it('docx: un salto manual seguido de la marca de Word no da una página en blanco', async () => {
    const doc = (await convertDocx(ejemplo('Ejemplo_word_code.docx'), { render: fakeRender, outputType: 'uint8array' })).blob;
    const zip = await JSZip.loadAsync(doc);
    let xml = await zip.file('word/document.xml').async('string');
    const first = xml.indexOf('<w:p ') >= 0 ? xml.indexOf('<w:p ') : xml.indexOf('<w:p>');
    xml = xml.slice(0, first)
      + '<w:p><w:r><w:t>Antes</w:t></w:r><w:r><w:br w:type="page"/></w:r></w:p>'
      + '<w:p><w:r><w:lastRenderedPageBreak/><w:t>Después</w:t></w:r></w:p>'
      + xml.slice(first);
    zip.file('word/document.xml', xml);
    const tagged = await JSZip.loadAsync(await tagDocxForViewer(await zip.generateAsync({ type: 'uint8array' })));
    const out = await tagged.file('word/document.xml').async('string');
    expect(out).toContain('w:type="page"');
    expect(out).not.toMatch(/lastRenderedPageBreak\/><w:t>Después/);
  });
});
