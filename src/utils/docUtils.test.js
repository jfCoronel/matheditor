import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { extractSvgsFromDoc } from './docUtils';

const b64url = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
const svgWith = meta => `<svg xmlns="http://www.w3.org/2000/svg" id="lxs2-${b64url(meta)}" width="1pt" height="1pt"/>`;

// PNG con bloques tEXt hechos a mano (el lector no comprueba el CRC); el Blob de
// jsdom no tiene arrayBuffer() y no se pueden usar las funciones de svgUtils.
function pngWith(texts) {
  const enc = new TextEncoder();
  const chunk = (type, data) => {
    const out = new Uint8Array(12 + data.length);
    new DataView(out.buffer).setUint32(0, data.length);
    out.set(enc.encode(type), 4);
    out.set(data, 8);
    return out;
  };
  const parts = [Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', new Uint8Array(13))];
  for (const [k, v] of Object.entries(texts)) parts.push(chunk('tEXt', enc.encode(`${k}\0${v}`)));
  parts.push(chunk('IEND', new Uint8Array(0)));
  return Uint8Array.from(parts.flatMap(p => [...p]));
}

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
