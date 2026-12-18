import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import JSZip from 'jszip';
import { listDocEquations, updateDocEquation, insertDocEquation, deleteDocEquation, docKind } from './docEdit';
import { fakeRender, pngWith } from './testHelpers';
import { ptToEmu } from './ooxml';
import { parseXml } from './xmlUtils';
import { odpPageSize, odpPages } from './presEdit';
import { renderPptxForViewer, renderOdpForViewer } from './presViewer';

const EJEMPLO = { pptx: 'Ejemplo de powerpoint.pptx', odp: 'Ejemplo de libreoffice impress.odp' };
const ejemplo = kind => readFileSync(resolve(process.cwd(), 'ejemplos', EJEMPLO[kind]));
const nueva = (source, name = '') => ({
  ...fakeRender({ source, mode: 'tex', fontSize: 12, name }),
  png: pngWith({}), widthPt: 50, heightPt: 20, depthPt: 4, source, name,
});
const files = async (bytes, dir) => Object.keys((await JSZip.loadAsync(bytes)).files).filter(p => p.startsWith(dir));
const fuentes = eqs => eqs.map(e => e.latex);

// Los ejemplos pueden traer ya ecuaciones: se les añaden tres, dos en la primera
// diapositiva y una en la segunda, y los tests miran solo esas
const NUEVAS = ['E=mc^2', 'a^2+b^2=c^2', 'e^{i\\pi}+1=0'];
async function conEcuaciones(kind) {
  let bytes = ejemplo(kind);
  for (const [slide, src] of [[0, NUEVAS[0]], [1, NUEVAS[2]], [0, NUEVAS[1]]]) {
    bytes = (await insertDocEquation(bytes, kind, { slide, x: 0.5, y: 0.6 }, nueva(src, src.slice(0, 3)))).bytes;
  }
  return bytes;
}

describe('presentaciones', () => {
  it('se reconocen como formatos editables', () => {
    expect(docKind('charla.pptx')).toBe('pptx');
    expect(docKind('charla.ODP')).toBe('odp');
  });

  for (const kind of ['pptx', 'odp']) {
    const dir = kind === 'pptx' ? 'ppt/media/' : 'Pictures/';

    it(`${kind}: crea ecuaciones en su diapositiva, en el orden de la presentación`, async () => {
      const antes = await listDocEquations(ejemplo(kind), kind);
      const eqs = await listDocEquations(await conEcuaciones(kind), kind);
      expect(eqs.length).toBe(antes.length + 3);
      // Las de la primera diapositiva van antes que la de la segunda
      expect(fuentes(eqs).filter(l => NUEVAS.includes(l))).toEqual(NUEVAS);
      // Las que ya había siguen ahí
      expect(fuentes(eqs).filter(l => !NUEVAS.includes(l))).toEqual(fuentes(antes));
    });

    it(`${kind}: la ecuación nueva queda centrada en el punto y dentro de la diapositiva`, async () => {
      const original = ejemplo(kind);
      const antes = (await listDocEquations(original, kind)).length;
      const { bytes } = await insertDocEquation(original, kind, { slide: 1, x: 0.5, y: 0.5 }, nueva('x'));
      const zip = await JSZip.loadAsync(bytes);
      if (kind === 'pptx') {
        const xml = await zip.file('ppt/slides/slide2.xml').async('string');
        const cx = ptToEmu(50), cy = ptToEmu(20);
        expect(xml).toContain(`<a:off x="${Math.round(12192000 / 2 - cx / 2)}" y="${Math.round(6858000 / 2 - cy / 2)}"/>`);
        expect(xml).toMatch(/<asvg:svgBlip [^>]*r:embed="rId\d+"/);
        expect(await zip.file('[Content_Types].xml').async('string')).toContain('Extension="svg"');
      } else {
        const xml = await zip.file('content.xml').async('string');
        const content = parseXml(xml);
        const { width } = odpPageSize(parseXml(await zip.file('styles.xml').async('string')), odpPages(content)[1]);
        const w = 50 * 2.54 / 72;
        expect(xml).toContain(`svg:x="${(width / 2 - w / 2).toFixed(3)}cm"`);
        expect(await zip.file('META-INF/manifest.xml').async('string')).toMatch(/Pictures\/eq-ecuacion\.svg/);
        expect(Object.keys(zip.files)[0]).toBe('mimetype');
      }
      const lejos = await insertDocEquation(bytes, kind, { slide: 0, x: 1, y: 1 }, nueva('y'));
      expect((await listDocEquations(lejos.bytes, kind)).length).toBe(antes + 2);
      await expect(insertDocEquation(bytes, kind, { slide: 7, x: 0.5, y: 0.5 }, nueva('z'))).rejects.toThrow('place-gone');
    });

    it(`${kind}: cambia una ecuación sin tocar las demás ni dejar imágenes huérfanas`, async () => {
      const bytes = await conEcuaciones(kind);
      const antes = await listDocEquations(bytes, kind);
      const elegida = antes.find(e => e.latex === NUEVAS[2]);
      const out = await updateDocEquation(bytes, kind, elegida.index, nueva('\\beta', elegida.eqName));
      expect(fuentes(await listDocEquations(out, kind))).toEqual(fuentes(antes).map(l => (l === NUEVAS[2] ? '\\beta' : l)));
      expect((await files(out, dir)).length).toBe((await files(bytes, dir)).length);
    });

    it(`${kind}: borra una ecuación y su imagen`, async () => {
      const bytes = await conEcuaciones(kind);
      const antes = await listDocEquations(bytes, kind);
      const out = await deleteDocEquation(bytes, kind, antes.find(e => e.latex === NUEVAS[0]).index);
      expect(fuentes(await listDocEquations(out, kind))).toEqual(fuentes(antes).filter(l => l !== NUEVAS[0]));
      expect((await files(out, dir)).length).toBeLessThan((await files(bytes, dir)).length);
      await expect(deleteDocEquation(bytes, kind, 99)).rejects.toThrow('equation-gone');
    });
  }

  it('pptx: una imagen que usan dos diapositivas no se borra con la primera', async () => {
    const bytes = await conEcuaciones('pptx');
    const zip = await JSZip.loadAsync(bytes);
    // La diapositiva 2 pasa a usar también la imagen de la primera ecuación
    const rels1 = await zip.file('ppt/slides/_rels/slide1.xml.rels').async('string');
    const target = /Target="(\.\.\/media\/eq-E_m[^"]*\.svg)"/.exec(rels1)[1];
    let rels2 = await zip.file('ppt/slides/_rels/slide2.xml.rels').async('string');
    rels2 = rels2.replace('</Relationships>', `<Relationship Id="rId99" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${target}"/></Relationships>`);
    zip.file('ppt/slides/_rels/slide2.xml.rels', rels2);
    const shared = await zip.generateAsync({ type: 'uint8array' });

    const primera = (await listDocEquations(shared, 'pptx')).find(e => e.latex === NUEVAS[0]);
    const out = await deleteDocEquation(shared, 'pptx', primera.index);
    expect((await JSZip.loadAsync(out)).file(`ppt/${target.slice(3)}`)).not.toBeNull();
  });

  for (const [kind, render] of [['pptx', renderPptxForViewer], ['odp', renderOdpForViewer]]) {
    it(`${kind}: el visor pinta cada diapositiva y marca las ecuaciones con su posición`, async () => {
      const bytes = await conEcuaciones(kind);
      const host = document.createElement('div');
      host.append(...await render(bytes));
      const slides = host.querySelectorAll('.pres-slide');
      expect(slides.length).toBe(2);
      expect([...slides].map(s => s.dataset.slide)).toEqual(['0', '1']);
      const marcadas = [...host.querySelectorAll('img.mdx-eq')].map(img => Number(/mdx-eq-(\d+)/.exec(img.className)[1]));
      expect(marcadas).toEqual((await listDocEquations(bytes, kind)).map(e => e.index));
      // El texto de las diapositivas
      expect(slides[0].textContent).toContain(kind === 'pptx' ? 'Ejemplo de powerpoint' : 'Ejemplo para probar MathEditor');
      expect(slides[1].textContent).toContain(kind === 'pptx' ? 'Para ver las ecuaciones' : 'Como opera MathEditor');
      // Y no los «Haga clic…» de los marcadores vacíos
      expect(host.textContent).not.toMatch(/Haga clic/);
    });
  }
});
