// Cambiar la fuente de MathJax sin recargar la página.
//
// MathJax 4 elige la fuente al arrancar (index.html lee 'mj-font'). Para cambiarla
// después se hace lo mismo que su menú contextual al cambiar de salida: se carga el
// componente de la fuente, se crea otra salida SVG con ella y se pone en lugar de
// la del documento de MathJax. Lo que se componga a partir de entonces sale con la
// fuente nueva (tex2svgPromise y asciimath2svgPromise usan esa salida).

const DEFAULT_FONT = 'mathjax-newcm';

/**
 * font: '' para la de por defecto, o 'mathjax-stix2', 'mathjax-fira'…
 * MJ: el MathJax de la página, o el de Node (cli/render.js)
 */
export async function setMathJaxFont(font, MJ = window.MathJax) {
  const name = font || DEFAULT_FONT;
  const doc = MJ?.startup?.document;
  if (!doc || !MJ.loader) throw new Error('MathJax no está listo');

  // La ruta de la fuente, como la pone MathJax al arrancar con ella
  MJ.config.loader.paths ??= {};
  MJ.config.loader.paths[name] ??= `[fonts]/${name}-font`;
  await MJ.loader.load(`[${name}]/svg`);

  const mod = MJ._.output.fonts?.[name]?.svg_ts;
  const FontData = mod && Object.values(mod).find(v => typeof v === 'function');
  if (!FontData) throw new Error(`Fuente no disponible: ${name}`);

  const SVG = MJ._.output.svg_ts.SVG;
  const output = new SVG({
    ...MJ.config.svg,
    fontData: FontData,
    // Los trozos de la fuente que se cargan según los símbolos que se usan
    dynamicPrefix: `[${name}]/svg/dynamic`,
  });
  output.setAdaptor(doc.adaptor);
  output.initialize?.();
  doc.outputJax = output;
  MJ.startup.output = output;
}
