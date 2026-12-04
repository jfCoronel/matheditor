import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import JSZip from 'jszip';
import { AppError, errorText } from './appError';
import { translations } from '../i18n/translations';
import { convertDocx } from './docxInject';
import { revertOdt } from './odtRevert';
import { fakeRender } from './testHelpers';

const { es, en } = translations;

describe('errores en el idioma de la interfaz', () => {
  it('un código se traduce con sus datos', () => {
    const e = new AppError('unsupported-format', { ext: 'rtf' });
    expect(errorText(e, es)).toBe('Formato no soportado: .rtf');
    expect(errorText(e, en)).toBe('Unsupported format: .rtf');
  });

  it('un error sin código se muestra tal cual', () => {
    expect(errorText(new Error('Missing close brace'), en)).toBe('Missing close brace');
  });

  it('los dos idiomas tienen los mismos códigos', () => {
    expect(Object.keys(en.errors).sort()).toEqual(Object.keys(es.errors).sort());
  });

  it('un archivo que no es del formato da un error traducible', async () => {
    const zip = new JSZip(); zip.file('hola.txt', 'hola');
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    await expect(revertOdt(bytes)).rejects.toMatchObject({ code: 'not-odt' });
  });

  it('el comentario de error del documento sale en el idioma pedido', async () => {
    const doc = readFileSync(resolve(process.cwd(), 'ejemplos', 'Ejemplo_word_code.docx'));
    const out = await convertDocx(doc, {
      render: fakeRender, outputType: 'uint8array',
      errorComment: (kind, e) => en.docErrorComment(kind, errorText(e, en)),
    });
    const comments = await (await JSZip.loadAsync(out.blob)).file('word/comments.xml').async('string');
    expect(comments).toContain('LaTeX error: Missing close brace');
  });
});
