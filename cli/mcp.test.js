// @vitest-environment node
// El servidor MCP como lo ve un asistente: se lanza por stdio con el cliente de
// la librería MCP y se llaman sus herramientas sobre los documentos de ejemplo.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, copyFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const SERVER = new URL('./mcp.js', import.meta.url).pathname;
const EJEMPLOS = new URL('../ejemplos/', import.meta.url).pathname;

let dir, client;
const call = async (name, args) => {
  const r = await client.callTool({ name, arguments: args });
  return { isError: !!r.isError, json: JSON.parse(r.content[0].text), content: r.content };
};

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'matheditor-mcp-'));
  copyFileSync(join(EJEMPLOS, 'Ejemplo_word_code.docx'), join(dir, 'doc_code.docx'));
  copyFileSync(join(EJEMPLOS, 'Ejemplo_word_svg.docx'), join(dir, 'varias.docx'));
  client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [SERVER], env: { ...process.env, MATHEDITOR_LANG: 'es' },
  }));
}, 30000);

afterAll(async () => {
  await client?.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('servidor MCP', () => {
  it('ofrece las cinco herramientas, con instrucciones de uso', async () => {
    const { tools } = await client.listTools();
    expect(tools.map(t => t.name).sort()).toEqual(
      ['convert_document', 'list_equations', 'render_equation', 'revert_document', 'set_equation']);
    expect(tools.find(t => t.name === 'list_equations').annotations.readOnlyHint).toBe(true);
    expect(client.getInstructions()).toContain('$$…$$');
  });

  it('convierte, lista, cambia y devuelve a código un documento', async () => {
    const conv = await call('convert_document', { path: join(dir, 'doc_code.docx') });
    expect(conv.isError).toBe(true);                         // el ejemplo trae una fórmula mal
    expect(conv.json).toMatchObject({ converted: 5, failed: 1, output: join(dir, 'doc_svg.docx') });
    expect(conv.json.failures[0].error).toBe('Missing close brace');

    const list = await call('list_equations', { path: join(dir, 'doc_svg.docx') });
    expect(list.json.count).toBe(5);

    // Con otra fuente en el mismo proceso: el servidor cambia de fuente sobre la marcha
    const set = await call('set_equation', { path: join(dir, 'doc_svg.docx'), eq: 1, latex: 'e^{i\\pi}+1=0', font: 'stix2' });
    expect(set.isError).toBe(false);
    const after = (await call('list_equations', { path: join(dir, 'doc_svg.docx') })).json.equations;
    expect(after[0]).toMatchObject({ code: 'e^{i\\pi}+1=0', font: 'mathjax-stix2' });
    expect(after[1].font).toBe(list.json.equations[1].font);

    const rev = await call('revert_document', { path: join(dir, 'doc_svg.docx') });
    expect(rev.json.restored).toBe(5);
  }, 60000);

  it('varias set_equation a la vez sobre el mismo documento no se pisan', async () => {
    const path = join(dir, 'varias.docx');
    const nuevas = ['a_1', 'b_2', 'c_3', 'd_4'];
    const r = await Promise.all(nuevas.map((latex, i) => call('set_equation', { path, eq: i + 1, latex })));
    expect(r.every(x => !x.isError)).toBe(true);
    const codes = (await call('list_equations', { path })).json.equations.map(e => e.code);
    expect(codes.slice(0, 4)).toEqual(nuevas);
  }, 60000);

  it('render_equation devuelve la imagen, o el error de MathJax', async () => {
    const ok = await call('render_equation', { latex: '\\frac{a}{b}', output: join(dir, 'eq.svg') });
    expect(ok.isError).toBe(false);
    expect(ok.content[1]).toMatchObject({ type: 'image', mimeType: 'image/png' });
    expect(readFileSync(join(dir, 'eq.svg'), 'utf-8')).toContain('\\frac{a}{b}');

    const bad = await call('render_equation', { latex: '\\frac{a}{' });
    expect(bad).toMatchObject({ isError: true, json: { ok: false, error: 'Missing close brace' } });
  }, 30000);

  it('un documento que no existe da un error claro', async () => {
    const r = await call('list_equations', { path: join(dir, 'no.docx') });
    expect(r).toMatchObject({ isError: true, json: { error: `No existe el archivo ${join(dir, 'no.docx')}` } });
  });
});
