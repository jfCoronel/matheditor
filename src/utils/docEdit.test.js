import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import JSZip from 'jszip';
import { convertDocx } from './docxInject';
import { convertOdt } from './odtInject';
import { revertDocx } from './docxRevert';
import { revertOdt } from './odtRevert';
import { listDocEquations, updateDocEquation, findSameEquation } from './docEdit';
import { fakeRender, pngWith } from './testHelpers';
import { ptToEmu } from './ooxml';

const ejemplo = name => readFileSync(resolve(process.cwd(), 'ejemplos', name));

// La ecuación nueva, como la manda el editor (el render falso siempre da 24 × 12 pt)
const nueva = (source, name) => ({
  ...fakeRender({ source, mode: 'tex', fontSize: 12, name }),
  png: pngWith({}), widthPt: 50, heightPt: 20, depthPt: 4, source, name,
});

const mediaCount = async (bytes, dir, ext) =>
  Object.keys((await JSZip.loadAsync(bytes)).files).filter(p => p.startsWith(dir) && p.endsWith(ext)).length;

describe('editar una ecuación dentro del documento', () => {
  it('no añade al zip entradas de carpeta que Word no escribe', async () => {
    const original = ejemplo('Ejemplo_word_code.docx');
    const carpetas = async bytes => Object.keys((await JSZip.loadAsync(bytes)).files).filter(p => p.endsWith('/'));
    expect(await carpetas(original)).toEqual([]);
    const doc = (await convertDocx(original, { render: fakeRender, outputType: 'uint8array' })).blob;
    expect(await carpetas(doc)).toEqual([]);
    const out = await updateDocEquation(doc, 'docx', (await listDocEquations(doc, 'docx'))[0].index, nueva('y', 'a'));
    expect(await carpetas(out)).toEqual([]);
  });

  it('docx: cambia solo esa ecuación, con su tamaño, y no deja imágenes huérfanas', async () => {
    const doc = (await convertDocx(ejemplo('Ejemplo_word_code.docx'), { render: fakeRender, outputType: 'uint8array' })).blob;
    const antes = await listDocEquations(doc, 'docx');
    expect(antes.length).toBe(5);

    const elegida = antes[1];
    const out = await updateDocEquation(doc, 'docx', elegida.index, nueva('x^{10}', elegida.eqName));

    const despues = await listDocEquations(out, 'docx');
    expect(despues.map(e => e.latex)).toEqual(antes.map((e, i) => (i === 1 ? 'x^{10}' : e.latex)));
    expect(despues[1].eqName).toBe(elegida.eqName);
    expect(await mediaCount(out, 'word/media/', '.svg')).toBe(await mediaCount(doc, 'word/media/', '.svg'));

    const xml = await (await JSZip.loadAsync(out)).file('word/document.xml').async('string');
    expect(xml).toContain(`cx="${ptToEmu(50)}" cy="${ptToEmu(20)}"`);

    // Y la vuelta a código da la fórmula nueva
    const code = await revertDocx(out, { outputType: 'uint8array' });
    expect(code.restored).toBe(5);
    expect(await (await JSZip.loadAsync(code.blob)).file('word/document.xml').async('string')).toContain('x^{10}');
  });

  it('odt: igual', async () => {
    const doc = (await convertOdt(ejemplo('Ejemplo_libreoffice_code.odt'), { render: fakeRender, outputType: 'uint8array' })).blob;
    const antes = await listDocEquations(doc, 'odt');
    expect(antes.length).toBeGreaterThan(1);

    const out = await updateDocEquation(doc, 'odt', antes[0].index, nueva('y_{2}', antes[0].eqName));
    const despues = await listDocEquations(out, 'odt');
    expect(despues.map(e => e.latex)).toEqual(antes.map((e, i) => (i === 0 ? 'y_{2}' : e.latex)));
    expect(await mediaCount(out, 'Pictures/', '.svg')).toBe(await mediaCount(doc, 'Pictures/', '.svg'));

    const zip = await JSZip.loadAsync(out);
    expect(await zip.file('content.xml').async('string')).toContain('svg:width="50.000pt"');
    expect(Object.keys(zip.files)[0]).toBe('mimetype');
    expect((await revertOdt(out, { outputType: 'uint8array' })).restored).toBe(antes.length);
  });

  it('docx: una ecuación pegada como PNG pasa a ser SVG', async () => {
    const b64url = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="png" ContentType="image/png"/></Types>');
    zip.file('word/document.xml',
      `<w:document xmlns:w="${W}" xmlns:r="${R}" xmlns:a="${A}"><w:body><w:p>` +
      `<w:r><w:drawing><a:graphic><a:graphicData><a:blip r:embed="rId1"/></a:graphicData></a:graphic></w:drawing></w:r>` +
      `</w:p></w:body></w:document>`);
    zip.file('word/_rels/document.xml.rels',
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="${R}/image" Target="media/image1.png"/></Relationships>`);
    zip.file('word/media/image1.png', pngWith({ lxs2: `lxs2-${b64url({ f: 'a', m: 'tex', s: 12 })}` }));
    const doc = await zip.generateAsync({ type: 'uint8array' });

    const [eq] = await listDocEquations(doc, 'docx');
    const out  = await updateDocEquation(doc, 'docx', eq.index, nueva('b', ''));
    const res  = await JSZip.loadAsync(out);
    const xml  = await res.file('word/document.xml').async('string');
    expect(xml).toMatch(/<asvg:svgBlip [^>]*r:embed="rId2"/);   // el SVG, nuevo
    expect(xml).toMatch(/<a:blip r:embed="rId3"/);              // el PNG de respaldo, nuevo
    expect(res.file('word/media/image1.png')).toBeNull();
    expect(await res.file('[Content_Types].xml').async('string')).toContain('Extension="svg"');
    expect((await listDocEquations(out, 'docx'))[0].latex).toBe('b');
  });

  it('si en esa posición ya no hay ecuación, lo dice', async () => {
    const doc = (await convertDocx(ejemplo('Ejemplo_word_code.docx'), { render: fakeRender, outputType: 'uint8array' })).blob;
    await expect(updateDocEquation(doc, 'docx', 999, nueva('x', ''))).rejects.toThrow('equation-gone');
  });
});

describe('findSameEquation', () => {
  const eq = (index, latex, eqName = null, mode = 'tex') => ({ index, latex, eqName, parsed: { mode } });

  it('la encuentra aunque haya cambiado de sitio', () => {
    expect(findSameEquation(eq(2, 'x^2', '3'), [eq(0, 'a'), eq(3, 'b'), eq(5, 'x^2', '3')])).toBe(5);
  });
  it('con varias iguales, la más cercana a donde estaba', () => {
    expect(findSameEquation(eq(4, 'x'), [eq(0, 'x'), eq(5, 'x'), eq(9, 'x')])).toBe(5);
  });
  it('null si ya no está, si cambió el modo o si no había ninguna elegida', () => {
    expect(findSameEquation(eq(1, 'x'), [eq(1, 'y')])).toBeNull();
    expect(findSameEquation(eq(1, 'x'), [eq(1, 'x', null, 'asciimath')])).toBeNull();
    expect(findSameEquation(undefined, [eq(1, 'x')])).toBeNull();
  });
});
