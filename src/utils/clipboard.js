import { equationPng, escapeXml, svgForPasting } from './svgUtils.js';

// Copiar la ecuación para pegarla directamente en otra aplicación, sin pasar por un
// archivo. Los ClipboardItem se construyen al momento con promesas dentro: Safari
// exige que clipboard.write() se llame dentro del clic, y el PNG o el MathML se
// generan después.

const hasClipboardItem = () =>
  typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write;

// Las dos copias de imagen van como HTML con un <img> dentro, y NO como imagen
// suelta (image/png): Chrome decodifica y vuelve a codificar el PNG antes de dejarlo
// en el portapapeles del sistema, se pierde la resolución y las aplicaciones lo pegan
// a 72 ppp, varias veces más grande; Pages y LibreOffice además lo prefieren a
// cualquier otra versión. En el HTML la imagen llega intacta como data: URL.
//
// Ningún HTML sirve a la vez a Word y a Pages (probado en diciembre de 2026):
//   - Word no pinta un SVG dentro de HTML (sale en blanco), ni hace caso de los
//     comentarios condicionales [if mso] al pegar, ni acepta una data: URL en VML.
//     Toma el tamaño del atributo width/height, leído como px.
//   - Pages toma el tamaño propio de la imagen e ignora los atributos: un PNG a 3×
//     lo pega enorme; un SVG con el tamaño sin unidades, exacto y vectorial.
//   - LibreOffice respeta el style en pt con cualquiera de las dos.
// De ahí los dos botones.

/** Vectorial: bien en Pages y LibreOffice; Word no lo muestra. */
export async function copyEquationSvg(svgString) {
  if (!hasClipboardItem()) throw new Error('unsupported');
  const svg = new Blob([svgForPasting(svgString)], { type: 'image/svg+xml' });
  await navigator.clipboard.write([new ClipboardItem({
    'text/html': imgHtml(svg, svgString),
  })]);
}

/** PNG a 3×: bien en Word y LibreOffice; Pages lo pega demasiado grande. */
export async function copyEquationPng(svgString, source) {
  if (!hasClipboardItem()) throw new Error('unsupported');
  await navigator.clipboard.write([new ClipboardItem({
    'text/html': equationPng(svgString, source).then(png => imgHtml(png, svgString, source)),
  })]);
}

async function imgHtml(imageBlob, svgString, alt = '') {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload  = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(imageBlob);
  });
  const { widthPt, heightPt } = svgSizePt(svgString);
  const px = pt => Math.round(pt * 4 / 3);       // 1 px CSS = 0,75 pt
  const html =
    `<img src="${dataUrl}" width="${px(widthPt)}" height="${px(heightPt)}" ` +
    `style="width:${widthPt}pt;height:${heightPt}pt" alt="${escapeXml(alt)}">`;
  return new Blob([html], { type: 'text/html' });
}

export function svgSizePt(svgString) {
  const root = /<svg\b[^>]*>/.exec(svgString)?.[0] ?? '';
  const attr = name => parseFloat(new RegExp(`\\s${name}="([\\d.]+)pt"`).exec(root)?.[1]);
  return { widthPt: attr('width'), heightPt: attr('height') };
}

/**
 * MathML compacto y sin los atributos data-* de MathJax. Word convierte el MathML
 * pegado como texto en una ecuación nativa y editable.
 */
export function cleanMathml(mml) {
  return mml
    .replace(/\s+data-[\w-]+="[^"]*"/g, '')
    .replace(/>\s+</g, '><')
    .trim();
}

export async function copyEquationMathml(source, mode, display = true) {
  const mj = window.MathJax;
  const toMml = mode === 'asciimath' ? mj?.asciimath2mmlPromise : mj?.tex2mmlPromise;
  if (!toMml) throw new Error('unsupported');

  const text = toMml.call(mj, source, { display }).then(cleanMathml);

  if (hasClipboardItem()) {
    await navigator.clipboard.write([new ClipboardItem({
      'text/plain': text.then(s => new Blob([s], { type: 'text/plain' })),
    })]);
  } else if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(await text);
  } else {
    throw new Error('unsupported');
  }
}
