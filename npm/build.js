// Prepara el paquete de npm @jfcoronel/matheditor en npm/:
//   - dist/matheditor.js y dist/mcp.js: la línea de comandos y el servidor MCP, con
//     el código de cli/ y src/utils juntos (sin nada de la web).
//   - package.json: versión y dependencias copiadas del package.json principal, para
//     que nunca se desfasen.
//   - LICENSE.
//
// npm run build:npm    y después, desde npm/:  npm publish --access public

import { build } from 'vite';
import { readFile, writeFile, copyFile, rm, chmod } from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url);
const HERE = new URL('./', import.meta.url);
const root = JSON.parse(await readFile(new URL('package.json', ROOT), 'utf-8'));

// Lo que necesita la línea de comandos. Las fuentes que no son la de por defecto
// pesan de 9 a 20 MB cada una: van como dependencias opcionales (peer), que npm no
// instala solo; quien quiera una la instala aparte.
const RUNTIME = ['mathjax', '@mathjax/mathjax-newcm-font', '@mathjax/mathjax-mhchem-font-extension',
  'jsdom', '@resvg/resvg-js', 'jszip', '@modelcontextprotocol/sdk', 'zod'];
const OPTIONAL_FONTS = Object.keys(root.dependencies)
  .filter(d => /^@mathjax\/mathjax-.*-font(-extension)?$/.test(d) && !RUNTIME.includes(d));

const version = dep => {
  const v = root.dependencies[dep] ?? root.devDependencies?.[dep];
  if (!v) throw new Error(`${dep} no está en el package.json principal`);
  return v;
};

await rm(new URL('dist/', HERE), { recursive: true, force: true });
await build({
  configFile: false,
  root: new URL('..', HERE).pathname,
  logLevel: 'warn',
  publicDir: false,                  // los iconos y el CNAME de la web no van en el paquete
  build: {
    ssr: true,                       // para Node: las dependencias quedan fuera del paquete
    outDir: new URL('dist/', HERE).pathname,
    emptyOutDir: true,
    target: 'node20',
    minify: false,
    rolldownOptions: {
      input: {
        matheditor: new URL('cli/matheditor.js', ROOT).pathname,
        mcp:        new URL('cli/mcp.js', ROOT).pathname,
      },
      output: { format: 'es', entryFileNames: '[name].js', chunkFileNames: 'chunks/[name]-[hash].js' },
    },
  },
});

// Los dos ejecutables, con su #! y permiso de ejecución
for (const f of ['matheditor.js', 'mcp.js']) {
  const url = new URL(`dist/${f}`, HERE);
  let code = await readFile(url, 'utf-8');
  if (!code.startsWith('#!')) code = `#!/usr/bin/env node\n${code}`;
  await writeFile(url, code);
  await chmod(url, 0o755);
}

const pkg = {
  name: '@jfcoronel/matheditor',
  version: root.version,
  description: 'Editable equations in Word (.docx) and LibreOffice (.odt) documents, and in PowerPoint (.pptx) '
    + 'and Impress (.odp) presentations, from LaTeX or AsciiMath: command line and MCP server for AI assistants',
  keywords: ['latex', 'asciimath', 'mathjax', 'equation', 'svg', 'docx', 'odt', 'pptx', 'odp', 'word', 'libreoffice',
    'powerpoint', 'mcp', 'mcp-server'],
  homepage: 'https://matheditor.jfcoronel.org',
  repository: { type: 'git', url: 'git+https://github.com/jfCoronel/matheditor.git' },
  bugs: { url: 'https://github.com/jfCoronel/matheditor/issues' },
  author: 'Juan Francisco Coronel Toro (https://orcid.org/0000-0002-7732-1334)',
  license: 'MIT',
  type: 'module',
  bin: { matheditor: 'dist/matheditor.js', 'matheditor-mcp': 'dist/mcp.js' },
  files: ['dist', 'README.md', 'LICENSE'],
  engines: { node: '>=20' },
  dependencies: Object.fromEntries(RUNTIME.map(d => [d, version(d)])),
  peerDependencies: Object.fromEntries(OPTIONAL_FONTS.map(d => [d, version(d)])),
  peerDependenciesMeta: Object.fromEntries(OPTIONAL_FONTS.map(d => [d, { optional: true }])),
};
await writeFile(new URL('package.json', HERE), JSON.stringify(pkg, null, 2) + '\n');
await copyFile(new URL('LICENSE', ROOT), new URL('LICENSE', HERE));

console.log(`${pkg.name}@${pkg.version} listo en npm/ (${OPTIONAL_FONTS.length} fuentes opcionales)`);
