#!/usr/bin/env node
// Servidor MCP de MathEditor: las mismas órdenes que la línea de comandos
// (commands.js), como herramientas para asistentes de IA (Claude Desktop, Claude
// Code y cualquier cliente MCP). Se comunica por stdio: el cliente lo lanza con
//   node /ruta/a/matheditor/cli/mcp.js
//
// Las descripciones de las herramientas van en inglés: las lee el modelo, no el
// usuario. Los mensajes de resultado salen en el idioma de MATHEDITOR_LANG.

import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import { createCommands, FONTS } from './commands.js';

const VERSION = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf-8')).version;
const commands = createCommands();

const INSTRUCTIONS = `MathEditor puts editable equations into Word (.docx) and LibreOffice Writer (.odt) documents.
Each equation becomes an SVG image (with a PNG fallback) that carries its LaTeX or AsciiMath source,
so it can still be edited later in MathEditor (https://matheditor.jfcoronel.org) or with these tools.

Recommended workflow to add equations to a document:
1. Write the document with any tool, putting each formula in place as $$…$$ (LaTeX) or $$$…$$$ (AsciiMath).
   A formula with no text before it in its paragraph becomes a display equation (it may be followed by its
   number, e.g. "(3)"); a formula inside running text stays inline.
2. Call convert_document. It writes <name>_svg.docx/.odt next to the original and numbers the equations.
   If some formulas fail, the result lists each one with MathJax's error message: fix them in the
   original document and convert again (formulas that fail stay as text in the output, with a comment).
   To check a formula beforehand, use render_equation without an output path.
3. To change one equation afterwards: list_equations to find its position, then set_equation.
   These two also work on presentations (.pptx from PowerPoint, .odp from Impress) holding MathEditor
   equations; convert_document does not.

Paths: use absolute paths; relative ones are resolved against the server's working directory.`;

// ------------------------------------------------------------------ helpers

const expand = p => (p == null ? p : resolve(p.replace(/^~(?=$|\/)/, homedir())));

const sourceSchema = {
  latex:     z.string().optional().describe('The equation in LaTeX, without $$ delimiters'),
  asciimath: z.string().optional().describe('The equation in AsciiMath, instead of latex'),
};
const styleSchema = {
  name:   z.string().optional().describe('Equation name or number stored in its metadata'),
  size:   z.number().positive().optional().describe('Font size in points (12 by default)'),
  font:   z.enum(FONTS).optional().describe('Math font (newcm is the default)'),
  inline: z.boolean().optional().describe('Typeset in inline (text) style instead of display style'),
};

// Lo que devuelve cada herramienta: el resultado en JSON y, si lo hay, la imagen
async function respond(task) {
  try {
    const result = await task();
    const content = [{ type: 'text', text: JSON.stringify(result.json, null, 2) }];
    if (result.png) content.push({ type: 'image', data: Buffer.from(result.png).toString('base64'), mimeType: 'image/png' });
    // exit 2: alguna fórmula no se ha podido componer; el resultado dice cuáles y por qué
    return { content, isError: result.exit !== 0 };
  } catch (e) {
    return { content: [{ type: 'text', text: JSON.stringify({ ok: false, error: commands.describeError(e) }, null, 2) }], isError: true };
  }
}

// Una llamada cada vez por documento. Los asistentes lanzan a veces varias a la vez
// sobre el mismo archivo, y cada set_equation lo lee entero y lo reescribe: sin
// esperar su turno, la última en acabar borraría los cambios de las demás (y un
// list_equations podría leer el archivo a medio escribir). Las de documentos
// distintos siguen en paralelo.
const queues = new Map();
function oneAtATime(path, task) {
  const prev = queues.get(path) ?? Promise.resolve();
  const run  = prev.then(task);           // respond() no rechaza nunca
  queues.set(path, run);
  run.then(() => { if (queues.get(path) === run) queues.delete(path); });
  return run;
}

// ------------------------------------------------------------------ tools

const server = new McpServer({ name: 'matheditor', version: VERSION }, { instructions: INSTRUCTIONS });

server.registerTool('convert_document', {
  title: 'Convert $$…$$ formulas into equation images',
  description: 'Replaces every $$…$$ (LaTeX) and $$$…$$$ (AsciiMath) expression in a .docx or .odt document '
    + 'with a numbered, editable equation image. Writes a new file (by default <name>_svg.<ext> next to the '
    + 'original) and leaves the original untouched. Returns how many were converted and, for each failure, the '
    + 'formula and the MathJax error.',
  inputSchema: {
    path:   z.string().describe('Absolute path of the .docx or .odt document'),
    output: z.string().optional().describe('Where to write the result (default: <name>_svg.<ext> beside it)'),
    font:   styleSchema.font,
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}, ({ path, output, font }) => oneAtATime(expand(path), () => respond(() => commands.convert(expand(path), { output: expand(output), font }))));

server.registerTool('revert_document', {
  title: 'Turn equation images back into $$…$$ code',
  description: 'The reverse of convert_document: every MathEditor equation image in a .docx or .odt becomes '
    + 'its $$…$$ / $$$…$$$ source again. Writes a new file (default <name>_code.<ext>).',
  inputSchema: {
    path:   z.string().describe('Absolute path of the .docx or .odt document'),
    output: z.string().optional().describe('Where to write the result (default: <name>_code.<ext> beside it)'),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}, ({ path, output }) => oneAtATime(expand(path), () => respond(() => commands.revert(expand(path), { output: expand(output) }))));

server.registerTool('list_equations', {
  title: 'List the equations in a document',
  description: 'Lists the MathEditor equations in a .docx or .odt document (or a .pptx or .odp presentation), in order: position (eq, used by '
    + 'set_equation), name, mode (tex or asciimath), source code, display or inline, size and font.',
  inputSchema: { path: z.string().describe('Absolute path of the .docx, .odt, .pptx or .odp file') },
  annotations: { readOnlyHint: true, openWorldHint: false },
}, ({ path }) => oneAtATime(expand(path), () => respond(() => commands.list(expand(path)))));

server.registerTool('set_equation', {
  title: 'Change one equation in a document',
  description: 'Replaces the equation at position eq (as given by list_equations) with new LaTeX or AsciiMath. '
    + 'Modifies the document in place unless output is given. Name, size, font and style are kept unless given. '
    + 'If the new formula does not typeset, the document is not touched and the MathJax error is returned.',
  inputSchema: {
    path:   z.string().describe('Absolute path of the .docx, .odt, .pptx or .odp file'),
    eq:     z.number().int().positive().describe('Position of the equation, from list_equations (1 = first)'),
    ...sourceSchema,
    ...styleSchema,
    output: z.string().optional().describe('Write the result here instead of modifying the document'),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
}, args => oneAtATime(expand(args.path), () => respond(() => commands.set(expand(args.path), { ...args, output: expand(args.output) }))));

server.registerTool('render_equation', {
  title: 'Typeset a single equation',
  description: 'Typesets one equation and returns its size and a preview image. Without output it only checks '
    + 'that the formula is valid (returning the MathJax error if not). With output (.svg or .png) it also saves '
    + 'the image, with its source code inside so MathEditor can edit it later.',
  inputSchema: {
    ...sourceSchema,
    ...styleSchema,
    output: z.string().optional().describe('Absolute path ending in .svg or .png to save the image'),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}, args => respond(() => commands.render({ ...args, output: expand(args.output) })));

await server.connect(new StdioServerTransport());
