#!/usr/bin/env node
// MathEditor desde la línea de comandos: lo mismo que la web hace con los
// documentos (convertir $$…$$ en imágenes y al revés, listar y cambiar
// ecuaciones), sin navegador. Pensado también para que lo use una IA: con --json
// todo sale como JSON, y cada fórmula que falla trae el mensaje real de MathJax.
//
// Los documentos resultantes son idénticos a los de la web: se pueden seguir
// editando en https://matheditor.jfcoronel.org.

import { readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { parseArgs } from 'node:util';

import { createNodeRenderer } from './render.js';
import { convertDocx } from '../src/utils/docxInject.js';
import { convertOdt } from '../src/utils/odtInject.js';
import { revertDocx } from '../src/utils/docxRevert.js';
import { revertOdt } from '../src/utils/odtRevert.js';
import { docKind, listDocEquations, updateDocEquation } from '../src/utils/docEdit.js';
import { outputName } from '../src/utils/docFile.js';
import { errorText } from '../src/utils/appError.js';
import { translations } from '../src/i18n/translations.js';

const VERSION = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf-8')).version;

const OPTIONS = {
  output:    { type: 'string',  short: 'o' },
  latex:     { type: 'string' },
  asciimath: { type: 'string' },
  eq:        { type: 'string' },
  name:      { type: 'string' },
  size:      { type: 'string' },
  font:      { type: 'string' },
  inline:    { type: 'boolean' },
  json:      { type: 'boolean' },
  lang:      { type: 'string' },
  help:      { type: 'boolean', short: 'h' },
  version:   { type: 'boolean', short: 'v' },
};

const FONTS = ['newcm', 'tex', 'stix2', 'termes', 'pagella', 'asana', 'bonum', 'schola', 'dejavu', 'fira', 'modern'];

const HELP = {
  es: `MathEditor ${VERSION} — ecuaciones editables en documentos .docx y .odt

Uso:
  matheditor convert <documento> [-o salida] [--font f]
      Cada $$…$$ (LaTeX) y $$$…$$$ (AsciiMath) pasa a ser su imagen, numerada.
      Por defecto se guarda como <documento>_svg.docx (o .odt) junto al original.
  matheditor revert <documento> [-o salida]
      Las imágenes de ecuaciones vuelven a ser $$…$$. Por defecto, <documento>_code.
  matheditor list <documento>
      Las ecuaciones del documento: posición, nombre, modo y código.
  matheditor set <documento> --eq N (--latex código | --asciimath código)
                 [--name nombre] [--size pt] [--font f] [--inline] [-o salida]
      Cambia la ecuación N (la posición que da list). Sin -o, modifica el documento.
      Lo que no se indica (nombre, tamaño, fuente, estilo) se conserva.
  matheditor render (--latex código | --asciimath código) [-o eq.svg|eq.png]
                    [--name nombre] [--size pt] [--font f] [--inline]
      Una ecuación suelta, en SVG o PNG con el código dentro. Sin -o, solo
      comprueba que sea correcta y da su tamaño.

Opciones comunes:
  --json        resultado en JSON (para scripts y asistentes de IA)
  --lang es|en  idioma de los mensajes (por defecto, el del sistema)
  --font        ${FONTS.join(', ')} (newcm es la de por defecto)

Códigos de salida: 0 bien · 1 error de uso o de archivo · 2 alguna fórmula no se ha podido convertir`,
  en: `MathEditor ${VERSION} — editable equations in .docx and .odt documents

Usage:
  matheditor convert <document> [-o output] [--font f]
      Every $$…$$ (LaTeX) and $$$…$$$ (AsciiMath) becomes its image, numbered.
      Saved as <document>_svg.docx (or .odt) next to the original by default.
  matheditor revert <document> [-o output]
      Equation images go back to $$…$$. <document>_code by default.
  matheditor list <document>
      The equations in the document: position, name, mode and code.
  matheditor set <document> --eq N (--latex code | --asciimath code)
                 [--name name] [--size pt] [--font f] [--inline] [-o output]
      Replaces equation N (the position given by list). Without -o, the document
      is modified in place. Anything not given (name, size, font, style) is kept.
  matheditor render (--latex code | --asciimath code) [-o eq.svg|eq.png]
                    [--name name] [--size pt] [--font f] [--inline]
      A single equation, as SVG or PNG with its code inside. Without -o, it only
      checks that it is valid and reports its size.

Common options:
  --json        JSON output (for scripts and AI assistants)
  --lang es|en  language of the messages (system language by default)
  --font        ${FONTS.join(', ')} (newcm is the default)

Exit codes: 0 ok · 1 usage or file error · 2 some formula could not be converted`,
};

const MSG = {
  es: {
    noFile: 'Falta el documento',
    notFound: f => `No existe el archivo ${f}`,
    notDoc: f => `${f}: solo se admiten documentos .docx y .odt`,
    noSource: 'Falta la ecuación: --latex "…" o --asciimath "…"',
    bothSources: 'Indica solo una de --latex y --asciimath',
    badEq: n => `--eq necesita la posición de una ecuación (1, 2, 3…), no «${n}»`,
    noEq: (n, total) => `No hay ecuación ${n}: el documento tiene ${total}`,
    badSize: s => `--size necesita un tamaño en puntos, no «${s}»`,
    badFont: f => `Fuente desconocida: ${f}. Disponibles: ${FONTS.join(', ')}`,
    badOut: 'La salida de render tiene que acabar en .svg o .png',
    unknown: c => `Orden desconocida: ${c}. Usa matheditor --help`,
    converted: (ok, bad, out) => `${ok} ecuaciones convertidas${bad ? `, ${bad} con error` : ''} → ${out}`,
    noFormulas: 'No hay expresiones $$…$$ ni $$$…$$$ en el documento',
    reverted: (ok, out) => `${ok} ecuaciones recuperadas como código → ${out}`,
    noImages: 'No hay imágenes de ecuaciones del editor en el documento',
    failed: (name, src, err) => `  ✗ ${name ? `(${name}) ` : ''}${src}\n      ${err}`,
    listEmpty: 'El documento no tiene ecuaciones del editor',
    updated: (n, out) => `Ecuación ${n} actualizada → ${out}`,
    rendered: out => `Guardada en ${out}`,
    valid: (w, h) => `Correcta · ${w.toFixed(1)} × ${h.toFixed(1)} pt`,
    invalid: err => `Error: ${err}`,
  },
  en: {
    noFile: 'Missing document',
    notFound: f => `File not found: ${f}`,
    notDoc: f => `${f}: only .docx and .odt documents are supported`,
    noSource: 'Missing equation: --latex "…" or --asciimath "…"',
    bothSources: 'Give only one of --latex and --asciimath',
    badEq: n => `--eq needs the position of an equation (1, 2, 3…), not "${n}"`,
    noEq: (n, total) => `There is no equation ${n}: the document has ${total}`,
    badSize: s => `--size needs a size in points, not "${s}"`,
    badFont: f => `Unknown font: ${f}. Available: ${FONTS.join(', ')}`,
    badOut: 'The output of render must end in .svg or .png',
    unknown: c => `Unknown command: ${c}. See matheditor --help`,
    converted: (ok, bad, out) => `${ok} equations converted${bad ? `, ${bad} with errors` : ''} → ${out}`,
    noFormulas: 'There are no $$…$$ or $$$…$$$ expressions in the document',
    reverted: (ok, out) => `${ok} equations turned back into code → ${out}`,
    noImages: 'There are no editor equation images in the document',
    failed: (name, src, err) => `  ✗ ${name ? `(${name}) ` : ''}${src}\n      ${err}`,
    listEmpty: 'The document has no editor equations',
    updated: (n, out) => `Equation ${n} updated → ${out}`,
    rendered: out => `Saved to ${out}`,
    valid: (w, h) => `Valid · ${w.toFixed(1)} × ${h.toFixed(1)} pt`,
    invalid: err => `Error: ${err}`,
  },
};

class UsageError extends Error {}

// ------------------------------------------------------------------ helpers

const systemLang = () => (process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || '').startsWith('es') ? 'es' : 'en';

function fontId(name) {
  if (name == null || name === '' || name === 'newcm') return '';
  const short = name.replace(/^mathjax-/, '');
  if (!FONTS.includes(short)) throw new UsageError(m.badFont(name));
  return `mathjax-${short}`;
}

function sourceOf(values) {
  if (values.latex != null && values.asciimath != null) throw new UsageError(m.bothSources);
  if (values.latex != null) return { source: values.latex, mode: 'tex' };
  if (values.asciimath != null) return { source: values.asciimath, mode: 'asciimath' };
  throw new UsageError(m.noSource);
}

function sizeOf(value) {
  if (value == null) return null;
  const n = Number(String(value).replace(',', '.'));
  if (!(n > 0 && n < 1000)) throw new UsageError(m.badSize(value));
  return n;
}

async function readDocument(path) {
  if (!path) throw new UsageError(m.noFile);
  const kind = docKind(path);
  if (!kind) throw new UsageError(m.notDoc(path));
  return { kind, bytes: new Uint8Array(await readFile(path)) };
}

const besideOriginal = (path, suffix) => join(dirname(path), outputName(basename(path), suffix));

// Una ecuación del documento, tal como la da list
const describe = (e, i) => ({
  eq: i + 1,
  name: e.eqName,
  mode: e.parsed?.mode ?? 'tex',
  code: e.latex,
  display: e.parsed?.display !== false,
  size: e.parsed?.fontSize ?? null,
  font: e.parsed?.fontFamily || null,
});

// ------------------------------------------------------------------ commands

async function convert(file, values) {
  const { kind, bytes } = await readDocument(file);
  const render = await createNodeRenderer({ font: fontId(values.font) });
  const run = kind === 'odt' ? convertOdt : convertDocx;
  const result = await run(bytes, {
    render,
    outputType: 'uint8array',
    errorComment: (k, e) => t.docErrorComment(k, errorText(e, t)),
  });
  const output = values.output ?? besideOriginal(file, '_svg');
  if (result.blob) await writeFile(output, result.blob);
  const failures = result.results.filter(r => !r.ok)
    .map(r => ({ name: r.name, mode: r.mode, code: r.source, error: r.error }));
  return {
    exit: failures.length ? 2 : 0,
    json: { ok: !failures.length, output: result.blob ? output : null,
            converted: result.converted, failed: result.failed, failures },
    text: result.blob
      ? [m.converted(result.converted, result.failed, output),
         ...failures.map(f => m.failed(f.name, f.code, f.error))].join('\n')
      : m.noFormulas,
  };
}

async function revert(file, values) {
  const { kind, bytes } = await readDocument(file);
  const run = kind === 'odt' ? revertOdt : revertDocx;
  const result = await run(bytes, { outputType: 'uint8array' });
  const output = values.output ?? besideOriginal(file, '_code');
  if (result.blob) await writeFile(output, result.blob);
  return {
    exit: 0,
    json: { ok: true, output: result.blob ? output : null, restored: result.restored, skipped: result.skipped },
    text: result.blob ? m.reverted(result.restored, output) : m.noImages,
  };
}

async function list(file) {
  const { kind, bytes } = await readDocument(file);
  const equations = (await listDocEquations(bytes, kind)).map(describe);
  const text = equations.length
    ? equations.map(e => `${String(e.eq).padStart(3)}  ${(e.name ?? '—').padEnd(8)} ${e.mode === 'asciimath' ? 'AsciiMath' : 'LaTeX    '}  ${e.code}`).join('\n')
    : m.listEmpty;
  return { exit: 0, json: { ok: true, count: equations.length, equations }, text };
}

async function set(file, values) {
  const { kind, bytes } = await readDocument(file);
  const n = Number(values.eq);
  if (!Number.isInteger(n) || n < 1) throw new UsageError(m.badEq(values.eq));
  const { source, mode } = sourceOf(values);

  const equations = await listDocEquations(bytes, kind);
  const current = equations[n - 1];
  if (!current) throw new UsageError(m.noEq(n, equations.length));

  // Lo que no se indica se conserva, como al editar en la web
  const font     = values.font != null ? fontId(values.font) : (current.parsed?.fontFamily || '');
  const fontSize = sizeOf(values.size) ?? current.parsed?.fontSize ?? 12;
  const name     = values.name ?? current.eqName ?? '';
  const display  = values.inline ? false : current.parsed?.display !== false;

  const render = await createNodeRenderer({ font });
  let eq;
  try {
    eq = await render({ source, mode, display, fontSize, name });
  } catch (e) {
    const error = errorText(e, t);
    return { exit: 2, json: { ok: false, eq: n, code: source, error }, text: m.invalid(error) };
  }
  const updated = await updateDocEquation(bytes, kind, current.index, { ...eq, source, name });
  const output = values.output ?? file;
  await writeFile(output, updated);
  return {
    exit: 0,
    json: { ok: true, output, eq: n, name: name || null, mode, code: source, size: fontSize, font: font || null, display },
    text: m.updated(n, output),
  };
}

async function renderOne(values) {
  const { source, mode } = sourceOf(values);
  const output = values.output;
  if (output && !/\.(svg|png)$/i.test(output)) throw new UsageError(m.badOut);
  const render = await createNodeRenderer({ font: fontId(values.font) });
  const fontSize = sizeOf(values.size) ?? 12;
  let eq;
  try {
    eq = await render({ source, mode, display: !values.inline, fontSize, name: values.name ?? '' });
  } catch (e) {
    const error = errorText(e, t);
    return { exit: 2, json: { ok: false, code: source, error }, text: m.invalid(error) };
  }
  if (output) await writeFile(output, /\.png$/i.test(output) ? eq.png : eq.svg);
  const size = { widthPt: +eq.widthPt.toFixed(3), heightPt: +eq.heightPt.toFixed(3), depthPt: +eq.depthPt.toFixed(3) };
  return {
    exit: 0,
    json: { ok: true, output: output ?? null, mode, code: source, ...size },
    text: output ? m.rendered(output) : m.valid(eq.widthPt, eq.heightPt),
  };
}

// ------------------------------------------------------------------ main

let values, positionals;
try {
  ({ values, positionals } = parseArgs({ options: OPTIONS, allowPositionals: true }));
} catch (e) {
  console.error(e.message);
  process.exit(1);
}

const lang = values.lang === 'en' || values.lang === 'es' ? values.lang : systemLang();
const m = MSG[lang];
const t = translations[lang];

const [command, file] = positionals;
if (values.version) { console.log(VERSION); process.exit(0); }
if (values.help || !command) { console.log(HELP[lang]); process.exit(0); }

try {
  const COMMANDS = {
    convert: () => convert(file, values),
    revert:  () => revert(file, values),
    list:    () => list(file),
    set:     () => set(file, values),
    render:  () => renderOne(values),
  };
  if (!COMMANDS[command]) throw new UsageError(m.unknown(command));
  const result = await COMMANDS[command]();
  console.log(values.json ? JSON.stringify(result.json, null, 2) : result.text);
  process.exit(result.exit);
} catch (e) {
  const error = e instanceof UsageError ? e.message
    : e.code === 'ENOENT' ? m.notFound(e.path)
    : errorText(e, t);
  if (values.json) console.log(JSON.stringify({ ok: false, error }, null, 2));
  else console.error(error);
  process.exit(1);
}
