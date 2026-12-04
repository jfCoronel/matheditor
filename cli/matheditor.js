#!/usr/bin/env node
// MathEditor desde la línea de comandos: lo mismo que la web hace con los
// documentos (convertir $$…$$ en imágenes y al revés, listar y cambiar
// ecuaciones), sin navegador. Pensado también para que lo use una IA: con --json
// todo sale como JSON, y cada fórmula que falla trae el mensaje real de MathJax.
//
// Los documentos resultantes son idénticos a los de la web: se pueden seguir
// editando en https://matheditor.jfcoronel.org.

import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

import { createCommands, systemLang, UsageError, FONTS, MSG } from './commands.js';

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
  matheditor mcp
      Arranca el servidor MCP (stdio) para asistentes de IA.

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
  matheditor mcp
      Starts the MCP server (stdio) for AI assistants.

Common options:
  --json        JSON output (for scripts and AI assistants)
  --lang es|en  language of the messages (system language by default)
  --font        ${FONTS.join(', ')} (newcm is the default)

Exit codes: 0 ok · 1 usage or file error · 2 some formula could not be converted`,
};

// ------------------------------------------------------------------ main

let values, positionals;
try {
  ({ values, positionals } = parseArgs({ options: OPTIONS, allowPositionals: true }));
} catch (e) {
  console.error(e.message);
  process.exit(1);
}

const lang = values.lang === 'en' || values.lang === 'es' ? values.lang : systemLang();
const commands = createCommands(lang);

const [command, file] = positionals;
if (values.version) { console.log(VERSION); process.exit(0); }
if (values.help || !command) { console.log(HELP[lang]); process.exit(0); }
// El servidor MCP, desde el mismo paquete: npx @jfcoronel/matheditor mcp
if (command === 'mcp') {
  if (values.lang) process.env.MATHEDITOR_LANG = lang;
  await import('./mcp.js');
} else {
  await runCommand();
}

async function runCommand() {
  const RUN = {
    convert: () => commands.convert(file, values),
    revert:  () => commands.revert(file, values),
    list:    () => commands.list(file),
    set:     () => commands.set(file, values),
    render:  () => commands.render(values),
  };
  try {
    if (!RUN[command]) throw new UsageError(MSG[lang].unknown(command));
    const result = await RUN[command]();
    console.log(values.json ? JSON.stringify(result.json, null, 2) : result.text);
    process.exit(result.exit);
  } catch (e) {
    const error = commands.describeError(e);
    if (values.json) console.log(JSON.stringify({ ok: false, error }, null, 2));
    else console.error(error);
    process.exit(1);
  }
}
