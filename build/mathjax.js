// MathJax servido desde la propia web, no desde el CDN, para que la app funcione
// sin conexión: el service worker puede guardar de antemano lo que haga falta.
//
// /mathjax/...                    -> node_modules/mathjax/...
// /mathjax/fonts/<fuente>-font/... -> node_modules/@mathjax/<fuente>-font/...
//
// Solo se copia lo que usa la salida SVG (ni CHTML ni los paquetes combinados).
// precacheEntries() da la lista que se guarda al instalar la app: el núcleo, las
// extensiones de TeX y la fuente por defecto. El resto (otras fuentes, alfabetos
// poco habituales) se guarda en la caché la primera vez que se usa.

import { createReadStream, existsSync, statSync, readFileSync } from 'node:fs';
import { cp, mkdir, readdir, writeFile } from 'node:fs/promises';
import { join, dirname, extname, relative, sep } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pkgDir = name => dirname(require.resolve(`${name}/package.json`));

export const MATHJAX_VERSION = JSON.parse(readFileSync(join(pkgDir('mathjax'), 'package.json'), 'utf-8')).version;

// Las fuentes que ofrece el selector (ActionButtons.jsx); newcm es la de por defecto
export const FONTS = ['newcm', 'tex', 'stix2', 'termes', 'pagella', 'asana', 'bonum',
  'schola', 'dejavu', 'fira', 'modern'];
const DEFAULT_FONT = 'newcm';
// Fuentes que traen algunas extensiones de TeX (\ce, \mathbbm, …); mhchem se carga
// sola al escribir \ce, así que se guarda de antemano
const FONT_EXTENSIONS = ['mhchem', 'bbm', 'bboldx', 'dsfont'];
const PRECACHED_EXTENSIONS = ['mhchem'];

// Lo que se copia de cada paquete (rutas relativas, carpetas enteras o archivos)
// (LICENSE: la licencia Apache 2.0 de MathJax pide acompañar con ella los archivos copiados)
const CORE_PARTS = ['startup.js', 'core.js', 'loader.js', 'input', 'output/svg.js',
  'ui', 'a11y', 'sre', 'adaptors', 'LICENSE'];
const FONT_PARTS = ['svg.js', 'svg'];

// Alfabetos que no son matemáticos: no se guardan de antemano (si se usan, sí al usarlos)
const NOT_PRECACHED = /\/(braille|braille-d|cherokee|arabic|devanagari|hebrew|cyrillic|cyrillic-ss|phonetics|phonetics-ss)\.js$/;

function sources() {
  const list = [{ from: pkgDir('mathjax'), to: '', parts: CORE_PARTS }];
  for (const f of FONTS)
    list.push({ from: pkgDir(`@mathjax/mathjax-${f}-font`), to: `fonts/mathjax-${f}-font`, parts: FONT_PARTS });
  for (const e of FONT_EXTENSIONS)
    list.push({ from: pkgDir(`@mathjax/mathjax-${e}-font-extension`), to: `fonts/mathjax-${e}-font-extension`, parts: FONT_PARTS });
  return list;
}

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...await walk(p));
    else out.push(p);
  }
  return out;
}

// Rutas públicas (sin /mathjax/) de todo lo que se copia
async function publicFiles() {
  const files = [];
  for (const s of sources()) {
    for (const part of s.parts) {
      const abs = join(s.from, part);
      if (!existsSync(abs)) continue;
      const list = statSync(abs).isDirectory() ? await walk(abs) : [abs];
      for (const f of list) files.push(join(s.to, relative(s.from, f)).split(sep).join('/'));
    }
  }
  return files;
}

/** Lo que se guarda al instalar la app (para workbox additionalManifestEntries). */
export async function precacheEntries() {
  const files = await publicFiles();
  const wanted = f =>
    // Núcleo, entradas, salida SVG y extensiones de TeX (se cargan según lo que se escribe)
    /^(startup|core|loader)\.js$/.test(f) || f.startsWith('input/') || f === 'output/svg.js'
    || f.startsWith('ui/') || f.startsWith('a11y/') || f.startsWith('adaptors/')
    // La fuente por defecto, salvo alfabetos no matemáticos
    || (f.startsWith(`fonts/mathjax-${DEFAULT_FONT}-font/`) && !NOT_PRECACHED.test(`/${f}`))
    || PRECACHED_EXTENSIONS.some(e => f.startsWith(`fonts/mathjax-${e}-font-extension/`));
  return files.filter(wanted).map(f => ({ url: `/mathjax/${f}`, revision: MATHJAX_VERSION }));
}

// Para cada fuente que no es la de por defecto, sus archivos de la salida SVG (sin
// alfabetos no matemáticos). La app los descarga al elegir la fuente, y el service
// worker los guarda: así la fuente elegida también funciona sin conexión.
async function fontsManifest() {
  const files = await publicFiles();
  const out = {};
  for (const f of FONTS) {
    if (f === DEFAULT_FONT) continue;
    out[`mathjax-${f}`] = files
      .filter(p => p.startsWith(`fonts/mathjax-${f}-font/`) && !NOT_PRECACHED.test(`/${p}`))
      .map(p => `/mathjax/${p}`);
  }
  return JSON.stringify({ version: MATHJAX_VERSION, fonts: out });
}

// /mathjax/<ruta> -> archivo en node_modules, o null
function resolvePublic(path) {
  for (const s of sources()) {
    const prefix = s.to ? `${s.to}/` : '';
    if (s.to && !path.startsWith(prefix)) continue;
    const rel = path.slice(prefix.length);
    if (!s.parts.some(p => rel === p || rel.startsWith(`${p}/`))) continue;
    const abs = join(s.from, rel);
    if (existsSync(abs) && statSync(abs).isFile()) return abs;
  }
  return null;
}

export function mathjaxPlugin() {
  let outDir = 'dist';
  return {
    name: 'mathjax-local',
    configResolved(config) { outDir = join(config.root, config.build.outDir); },

    configureServer(server) {
      server.middlewares.use('/mathjax/', async (req, res, next) => {
        if (req.url.split('?')[0] === '/fonts.json') {
          res.setHeader('Content-Type', 'application/json');
          res.end(await fontsManifest());
          return;
        }
        const abs = resolvePublic(decodeURIComponent(req.url.split('?')[0]).replace(/^\//, ''));
        if (!abs) return next();
        res.setHeader('Content-Type', extname(abs) === '.js' ? 'text/javascript' : 'application/octet-stream');
        createReadStream(abs).pipe(res);
      });
    },

    async writeBundle() {
      for (const s of sources()) {
        for (const part of s.parts) {
          const from = join(s.from, part);
          if (!existsSync(from)) continue;
          const to = join(outDir, 'mathjax', s.to, part);
          await mkdir(dirname(to), { recursive: true });
          await cp(from, to, { recursive: true });
        }
      }
      await writeFile(join(outDir, 'mathjax', 'fonts.json'), await fontsManifest());
    },
  };
}
