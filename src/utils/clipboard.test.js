// @vitest-environment node
// (el Blob de jsdom no tiene arrayBuffer(); aquí no hace falta DOM)
import { describe, it, expect } from 'vitest';
import { cleanMathml, svgSizePt } from './clipboard';
import { addPngDpi, addPngLatexMetadata } from './svgUtils';

describe('cleanMathml', () => {
  it('quita los data-* de MathJax y los espacios entre etiquetas', () => {
    const mml = `<math xmlns="http://www.w3.org/1998/Math/MathML" data-latex="\\frac{a}{b}" display="block">
  <mfrac data-latex="\\frac{a}{b}">
    <mi data-latex="a">a</mi>
    <mi data-latex="b">b</mi>
  </mfrac>
</math>`;
    expect(cleanMathml(mml)).toBe(
      '<math xmlns="http://www.w3.org/1998/Math/MathML" display="block">' +
      '<mfrac><mi>a</mi><mi>b</mi></mfrac></math>');
  });

  it('no toca los espacios dentro del texto', () => {
    expect(cleanMathml('<math><mtext>si y solo si</mtext></math>')).toBe('<math><mtext>si y solo si</mtext></math>');
  });
});

describe('svgSizePt', () => {
  it('lee el tamaño en puntos del <svg> raíz, no de los anidados', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="99.481pt" height="29.183pt" viewBox="0 0 1 1">' +
                '<svg width="5pt" height="5pt"/></svg>';
    expect(svgSizePt(svg)).toEqual({ widthPt: 99.481, heightPt: 29.183 });
  });
});

// Una PNG mínima: firma + IHDR (13 bytes de datos) + IEND. El contenido da igual,
// solo se comprueba dónde y cómo se insertan los bloques.
function tinyPng() {
  const bytes = new Uint8Array(8 + 25 + 12);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  bytes.set([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 8);       // longitud + 'IHDR'
  bytes.set([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44], 33);       // longitud + 'IEND'
  return new Blob([bytes], { type: 'image/png' });
}

const chunkTypes = bytes => {
  const types = [];
  for (let i = 8; i < bytes.length;) {
    const len = new DataView(bytes.buffer).getUint32(i);
    types.push(String.fromCharCode(...bytes.slice(i + 4, i + 8)));
    i += 12 + len;
  }
  return types;
};

describe('bloques de la PNG', () => {
  it('addPngDpi declara la resolución en píxeles por metro tras IHDR', async () => {
    const out = new Uint8Array(await (await addPngDpi(tinyPng(), 288)).arrayBuffer());
    expect(chunkTypes(out)).toEqual(['IHDR', 'pHYs', 'IEND']);
    const dv = new DataView(out.buffer, 33 + 8);
    expect(dv.getUint32(0)).toBe(11339);   // 288 ppp ≈ 11339 px/m
    expect(dv.getUint32(4)).toBe(11339);
    expect(out[33 + 8 + 8]).toBe(1);       // unidad: metro
  });

  it('se combina con el bloque tEXt del código', async () => {
    const png = await addPngLatexMetadata(await addPngDpi(tinyPng(), 288), 'x^2');
    expect(chunkTypes(new Uint8Array(await png.arrayBuffer()))).toEqual(['IHDR', 'tEXt', 'pHYs', 'IEND']);
  });
});
