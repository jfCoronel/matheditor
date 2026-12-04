// Errores que puede ver el usuario. Los módulos de documentos y de render no
// conocen el idioma de la interfaz, así que lanzan un código con sus datos, y la
// interfaz lo traduce al mostrarlo con errorText (los textos, en translations.js,
// dentro de t.errors). Un error sin código (los de MathJax, del navegador…) se
// muestra con su propio mensaje.

export class AppError extends Error {
  constructor(code, params = {}) {
    super(code);
    this.name = 'AppError';
    this.code = code;
    this.params = params;
  }
}

/** El texto de un error en el idioma de la interfaz. */
export function errorText(e, t) {
  const fmt = e?.code && t?.errors?.[e.code];
  if (fmt) return fmt(e.params ?? {});
  return e?.message ?? String(e);
}
