// Las fuentes de MathJax que no son la de por defecto no se guardan al instalar la
// app (son muchas y pesan). Al elegir una, con conexión, se descargan en segundo
// plano todos sus archivos, y el service worker los guarda: desde entonces también
// funciona sin conexión. La lista sale de /mathjax/fonts.json (build/mathjax.js).

const KEY = font => `mj-font-offline:${font}`;

/** Descarga los archivos de la fuente si no se han descargado ya para esta versión. */
export async function keepFontOffline(font) {
  // Sin un service worker que controle la página, lo descargado no se guardaría
  if (!font || !navigator.onLine || !navigator.serviceWorker?.controller) return;
  try {
    const manifest = await (await fetch('/mathjax/fonts.json', { cache: 'no-cache' })).json();
    const files = manifest.fonts?.[font];
    if (!files?.length || localStorage.getItem(KEY(font)) === manifest.version) return;
    // De uno en uno, para no competir con lo que está haciendo el usuario
    for (const url of files) {
      const res = await fetch(url);
      if (!res.ok) return;
      await res.arrayBuffer();
    }
    localStorage.setItem(KEY(font), manifest.version);
  } catch { /* sin conexión o sin almacenamiento: se intentará la próxima vez */ }
}
