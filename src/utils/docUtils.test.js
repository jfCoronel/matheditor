import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { extractSvgsFromDoc } from './docUtils';
import { pngWith } from './testHelpers';

const b64url = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
const svgWith = meta => `<svg xmlns="http://www.w3.org/2000/svg" id="lxs2-${b64url(meta)}" width="1pt" height="1pt"/>`;

async function docx(files) {
  const zip = new JSZip();
  for (const [path, data] of Object.entries(files)) zip.file(path, data);
  return new File([await zip.generateAsync({ type: 'uint8array' })], 'prueba.docx');
}

describe('extractSvgsFromDoc con PNG', () => {
  it('lista los PNG con metadatos, salvo el respaldo de un SVG ya listado', async () => {
    const a = { f: 'a^2', m: 'tex', s: 12, n: '1' };
    const b = { f: 'b^2', m: 'asciimath', s: 12, n: '2' };
    const items = await extractSvgsFromDoc(await docx({
      'word/media/eq-1.svg': svgWith(a),
      'word/media/eq-1.png': pngWith({ LaTeX: a.f, lxs2: `lxs2-${b64url(a)}` }),   // respaldo
      'word/media/image2.png': pngWith({ LaTeX: b.f, lxs2: `lxs2-${b64url(b)}` }), // pegado
      'word/media/foto.png': pngWith({}),                                          // ajeno
      'word/document.xml': '<w:document/>',
    }));
    expect(items.map(i => [i.name, i.latex, i.parsed.mode])).toEqual([
      ['eq-1.svg', 'a^2', 'tex'],
      ['image2.png', 'b^2', 'asciimath'],
    ]);
    expect(items[1].previewUrl).toMatch(/^data:image\/png;base64,/);
  });
});
