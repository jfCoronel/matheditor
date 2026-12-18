// @vitest-environment node
// La línea de comandos de verdad, con MathJax y resvg: convierte los documentos de
// ejemplo, los lista, cambia una ecuación y los devuelve a código.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, copyFileSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CLI = new URL('./matheditor.js', import.meta.url).pathname;
const EJEMPLOS = new URL('../ejemplos/', import.meta.url).pathname;

let dir;
const run = (...args) => {
  const r = spawnSync(process.execPath, [CLI, ...args, '--json', '--lang', 'es'], { cwd: dir, encoding: 'utf-8' });
  return { status: r.status, out: r.stdout ? JSON.parse(r.stdout) : null, stderr: r.stderr };
};

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'matheditor-cli-'));
  for (const f of ['Ejemplo_word_code.docx', 'Ejemplo_libreoffice_code.odt', 'Ejemplo de powerpoint.pptx', 'Ejemplo de libreoffice impress.odp']) copyFileSync(join(EJEMPLOS, f), join(dir, f));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe.each([['docx', 'Ejemplo_word'], ['odt', 'Ejemplo_libreoffice']])('matheditor con .%s', (ext, base) => {
  it('convert: las fórmulas pasan a imágenes y la que está mal se señala', () => {
    const { status, out } = run('convert', `${base}_code.${ext}`);
    expect(status).toBe(2);                          // el ejemplo trae una fórmula mal a propósito
    expect(out).toMatchObject({ converted: 5, failed: 1, output: `${base}_svg.${ext}` });
    expect(out.failures[0].error).toBe('Missing close brace');
    expect(existsSync(join(dir, `${base}_svg.${ext}`))).toBe(true);
  });

  it('list: las ecuaciones con su código', () => {
    const { status, out } = run('list', `${base}_svg.${ext}`);
    expect(status).toBe(0);
    expect(out.count).toBe(5);
    expect(out.equations.map(e => e.eq)).toEqual([1, 2, 3, 4, 5]);
    expect(out.equations.every(e => e.code)).toBe(true);
  });

  it('set: cambia una ecuación y conserva el resto', () => {
    const before = run('list', `${base}_svg.${ext}`).out.equations;
    const { status, out } = run('set', `${base}_svg.${ext}`, '--eq', '2', '--latex', 'a^2+b^2=c^2');
    expect(status).toBe(0);
    expect(out).toMatchObject({ eq: 2, code: 'a^2+b^2=c^2', name: before[1].name });
    const after = run('list', `${base}_svg.${ext}`).out.equations;
    expect(after[1].code).toBe('a^2+b^2=c^2');
    expect(after.filter((_, i) => i !== 1)).toEqual(before.filter((_, i) => i !== 1));
  });

  it('set: una fórmula mal no toca el documento', () => {
    const file = join(dir, `${base}_svg.${ext}`);
    const bytes = readFileSync(file);
    const { status, out } = run('set', `${base}_svg.${ext}`, '--eq', '1', '--latex', '\\frac{1}{');
    expect(status).toBe(2);
    expect(out).toMatchObject({ ok: false, error: 'Missing close brace' });
    expect(readFileSync(file).equals(bytes)).toBe(true);
  });

  it('revert: vuelven a ser código', () => {
    const { status, out } = run('revert', `${base}_svg.${ext}`);
    expect(status).toBe(0);
    expect(out.restored).toBe(5);
  });
});

describe.each([['pptx', 'Ejemplo de powerpoint'], ['odp', 'Ejemplo de libreoffice impress']])('matheditor con .%s', (ext, base) => {
  it('list y set funcionan con presentaciones', () => {
    const antes = run('list', `${base}.${ext}`);
    expect(antes.status).toBe(0);
    expect(antes.out.count).toBeGreaterThan(0);
    const { status } = run('set', `${base}.${ext}`, '--eq', '1', '--latex', 'x^2+y^2=1');
    expect(status).toBe(0);
    expect(run('list', `${base}.${ext}`).out.equations[0].code).toBe('x^2+y^2=1');
  });

  it('convert no admite presentaciones', () => {
    const { status } = run('convert', `${base}.${ext}`);
    expect(status).toBe(1);
  });
});

describe('matheditor render', () => {
  it('comprueba una ecuación sin guardarla', () => {
    expect(run('render', '--latex', '\\sqrt{x}').out).toMatchObject({ ok: true, output: null });
    const bad = run('render', '--latex', '\\sqrtt{x}');
    expect(bad.status).toBe(2);
    expect(bad.out.error).toBe('Comando desconocido: \\sqrtt');
  });

  it('guarda el SVG y el PNG con el código dentro', () => {
    expect(run('render', '--asciimath', 'x^2', '-o', 'eq.svg').status).toBe(0);
    expect(readFileSync(join(dir, 'eq.svg'), 'utf-8')).toContain('mode="asciimath"');
    expect(run('render', '--latex', 'x^2', '-o', 'eq.png').status).toBe(0);
    const png = readFileSync(join(dir, 'eq.png'));
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(png.includes('lxs2-')).toBe(true);
  });

  it('errores de uso: código 1', () => {
    expect(run('list', 'no-existe.docx')).toMatchObject({ status: 1, out: { ok: false, error: 'No existe el archivo no-existe.docx' } });
    expect(run('set', 'x.docx', '--eq', '1').status).toBe(1);
  });
});
