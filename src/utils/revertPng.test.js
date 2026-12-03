import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { revertDocx } from './docxRevert';
import { revertOdt } from './odtRevert';
import { pngWith } from './testHelpers';

// Ecuaciones pegadas con «Copiar → PNG»: en el documento son una imagen PNG
// normal, sin SVG, con el id lxs2 en un bloque tEXt. Junto a ellas, una foto.

const b64url = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
const eqPng  = meta => pngWith({ LaTeX: meta.f, lxs2: `lxs2-${b64url(meta)}` });
const photo  = pngWith({});
const textOf = xml => new DOMParser().parseFromString(xml, 'application/xml').documentElement.textContent;

async function zipOf(files) {
  const zip = new JSZip();
  for (const [path, data] of Object.entries(files)) zip.file(path, data);
  return zip.generateAsync({ type: 'uint8array' });
}

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const picRun = rid =>
  `<w:r><w:drawing><a:graphic><a:graphicData><a:blip r:embed="${rid}"/></a:graphicData></a:graphic></w:drawing></w:r>`;

describe('SVG, PNG → código con PNG pegados', () => {
  it('docx: recupera el PNG con metadatos, borra su imagen y deja la foto', async () => {
    const buf = await zipOf({
      'word/document.xml':
        `<w:document xmlns:w="${W}" xmlns:r="${R}" xmlns:a="${A}"><w:body>` +
        `<w:p><w:r><w:t xml:space="preserve">Sea </w:t></w:r>${picRun('rId1')}</w:p>` +
        `<w:p>${picRun('rId2')}</w:p></w:body></w:document>`,
      'word/_rels/document.xml.rels':
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="${R}/image" Target="media/image1.png"/>` +
        `<Relationship Id="rId2" Type="${R}/image" Target="media/image2.png"/></Relationships>`,
      'word/media/image1.png': eqPng({ f: 'a^2+b^2', m: 'tex', s: 12 }),
      'word/media/image2.png': photo,
    });
    const out = await revertDocx(buf, { outputType: 'uint8array' });
    expect(out).toMatchObject({ restored: 1, skipped: 0 });

    const zip = await JSZip.loadAsync(out.blob);
    expect(textOf(await zip.file('word/document.xml').async('string'))).toBe('Sea $$ a^2+b^2 $$');
    expect(zip.file('word/media/image1.png')).toBeNull();
    expect(zip.file('word/media/image2.png')).not.toBeNull();
    expect(await zip.file('word/_rels/document.xml.rels').async('string')).not.toContain('rId1');
  });

  it('odt: igual con un PNG en Pictures/, en AsciiMath', async () => {
    const ns = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" ' +
               'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" ' +
               'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" ' +
               'xmlns:xlink="http://www.w3.org/1999/xlink"';
    const frame = href => `<draw:frame><draw:image xlink:href="${href}"/></draw:frame>`;
    const buf = await zipOf({
      'mimetype': 'application/vnd.oasis.opendocument.text',
      'content.xml':
        `<office:document-content ${ns}><office:body><office:text>` +
        `<text:p>Sea ${frame('Pictures/eq.png')}</text:p><text:p>${frame('Pictures/foto.png')}</text:p>` +
        `</office:text></office:body></office:document-content>`,
      'Pictures/eq.png': eqPng({ f: 'sum_(i=1)^n i', m: 'asciimath', s: 12 }),
      'Pictures/foto.png': photo,
    });
    const out = await revertOdt(buf, { outputType: 'uint8array' });
    expect(out).toMatchObject({ restored: 1, skipped: 0 });

    const zip = await JSZip.loadAsync(out.blob);
    expect(textOf(await zip.file('content.xml').async('string'))).toBe('Sea $$$ sum_(i=1)^n i $$$');
    expect(zip.file('Pictures/eq.png')).toBeNull();
    expect(zip.file('Pictures/foto.png')).not.toBeNull();
  });
});
