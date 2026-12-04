// Escritura a mano: reconocimiento de ecuaciones manuscritas con Gemini.
//
// Adaptado del lápiz de pSolver (src/util/lapiz.js). La key de Gemini es del
// usuario y se guarda solo en su navegador (localStorage); la imagen del canvas
// viaja directamente del navegador a Google, sin pasar por ningún servidor nuestro.

import { AppError } from './appError.js';

// Modelos rápidos con visión, de más a menos recomendado para leer escritura a mano
// (la misma lista que pSolver, noviembre de 2026). Los "lite" van primero: menos
// latencia y bastan para una ecuación. Se puede sustituir por la lista que da Google
// para la key del usuario (buscarModelosDisponibles) o escribir uno que no esté.
export const MODELOS_RECOMENDADOS = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.8-flash',
  'gemini-3-flash-preview',
  'gemini-2.5-flash-lite',
];
export const MODELO_POR_DEFECTO = MODELOS_RECOMENDADOS[0];

const CLAVE_KEY    = 'mj-gemini-key';
const CLAVE_MODELO = 'mj-gemini-modelo';
const CLAVE_LISTA  = 'mj-gemini-modelos';

const API = 'https://generativelanguage.googleapis.com/v1beta';

// localStorage puede fallar (navegación privada, almacenamiento bloqueado)
const leer = (clave) => {
  try { return localStorage.getItem(clave) || ''; } catch { return ''; }
};
const escribir = (clave, valor) => {
  try {
    if (valor) localStorage.setItem(clave, valor); else localStorage.removeItem(clave);
  } catch { /* sin almacenamiento: dura lo que la sesión */ }
};

export const getKeyGemini = () => leer(CLAVE_KEY);
export const setKeyGemini = (key) => escribir(CLAVE_KEY, (key || '').trim());

export const getModeloGemini = () => leer(CLAVE_MODELO) || MODELO_POR_DEFECTO;
export const setModeloGemini = (modelo) => {
  const limpio = (modelo || '').trim().replace(/^models\//, '');
  if (limpio) escribir(CLAVE_MODELO, limpio);
  return getModeloGemini();
};

export const getListaModelos = () => {
  try {
    const lista = JSON.parse(leer(CLAVE_LISTA));
    if (Array.isArray(lista) && lista.length > 0) return lista;
  } catch { /* sin lista guardada */ }
  return MODELOS_RECOMENDADOS;
};
const setListaModelos = (lista) =>
  escribir(CLAVE_LISTA, lista === MODELOS_RECOMENDADOS ? '' : JSON.stringify(lista));
export const restaurarListaModelos = () => {
  setListaModelos(MODELOS_RECOMENDADOS);
  return MODELOS_RECOMENDADOS;
};

// Modelos a probar, en orden: el elegido y después todos los demás de la lista,
// empezando por los que le siguen y volviendo al principio
export const getModelosAProbar = (preferido, lista = getListaModelos()) => {
  const i = lista.indexOf(preferido);
  const resto = i < 0 ? lista : [...lista.slice(i + 1), ...lista.slice(0, i)];
  return [...new Set([preferido, ...resto])];
};

// Errores del modelo, no de la key: saturado (503), cuota del modelo agotada (429),
// fallo interno (500) o modelo no disponible para esta key (404)
const esErrorDelModelo = (estado) => [404, 429, 500, 503].includes(estado);

// De la lista de modelos de Google, los que sirven para leer una imagen y responder
// rápido: Flash y Flash-Lite que generan texto, sin los de voz, imagen, vídeo, etc.
const NO_SIRVEN = /tts|live|audio|image|embedding|transcribe|translate|robotics|omni|banana|computer|thinking|research/;
export const filtrarModelos = (modelos) => {
  const validos = modelos
    .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map(m => m.name.replace(/^models\//, ''))
    .filter(n => n.startsWith('gemini-') && n.includes('flash') && !NO_SIRVEN.test(n));
  // Los recomendados primero y en su orden; después los demás, de más nuevo a más viejo
  const recomendados = MODELOS_RECOMENDADOS.filter(n => validos.includes(n));
  const otros = validos.filter(n => !recomendados.includes(n)).sort().reverse();
  return [...new Set([...recomendados, ...otros])];
};

// Pedir a Google los modelos que puede usar la key y quedarse con los adecuados
export async function buscarModelosDisponibles() {
  const key = getKeyGemini();
  if (!key) throw new Error('sin_key');
  const modelos = [];
  let pagina = '';
  do {
    const url = `${API}/models?pageSize=1000` + (pagina ? '&pageToken=' + encodeURIComponent(pagina) : '');
    const respuesta = await fetch(url, { headers: { 'x-goog-api-key': key } });
    if ([400, 401, 403].includes(respuesta.status)) throw new Error('key_incorrecta');
    if (!respuesta.ok) throw new AppError('http-error', { status: respuesta.status });
    const datos = await respuesta.json();
    modelos.push(...(datos.models || []));
    pagina = datos.nextPageToken || '';
  } while (pagina);
  const lista = filtrarModelos(modelos);
  if (lista.length === 0) throw new Error('sin_modelos');
  setListaModelos(lista);
  return lista;
}

// Qué tiene que devolver según el modo del editor
const FORMATO = {
  tex: `Devuelve el código LaTeX (modo matemático) que reproduce la ecuación.
Reglas:
- Solo el contenido matemático: SIN delimitadores ($, $$, \\[ \\], \\( \\)) y SIN entornos equation.
- Si hay varias líneas alineadas usa \\begin{aligned} ... \\end{aligned} con & y \\\\.
- Usa los comandos estándar: \\frac, \\sqrt, \\int, \\sum, \\lim, \\partial, \\infty, \\cdot, \\le, \\ge, \\neq, \\to, letras griegas (\\alpha, \\Delta…), \\sin, \\cos, \\log, \\ln…
- Paréntesis que envuelven fracciones o sumatorios con \\left( ... \\right).
- Vectores con flecha encima: \\vec{v}; con barra: \\bar{x}; con gorro: \\hat{x}; derivada con punto: \\dot{x}.
- Matrices con \\begin{pmatrix} ... \\end{pmatrix} (o bmatrix/vmatrix según los delimitadores dibujados).
- Texto normal dentro de la ecuación con \\text{...}.
- Decimales tal como estén escritos (coma o punto).
- Solo paquetes estándar de amsmath (MathJax).`,
  asciimath: `Devuelve la ecuación en sintaxis AsciiMath (la que entiende MathJax).
Reglas:
- Fracciones: (a+b)/(c+d); potencias: x^2, e^(i pi); subíndices: x_1, a_(n+1).
- Raíces: sqrt(x), root(3)(x); integrales: int_a^b f(x) dx; sumatorios: sum_(i=1)^n.
- Letras griegas por su nombre: alpha, beta, Delta, pi, theta...
- Operadores: *, xx, -:, <=, >=, !=, ->, oo (infinito), del (parcial).
- Vectores: vec(v); barra: bar(x); gorro: hat(x); punto: dot(x).
- Matrices: [[a,b],[c,d]] o ((a,b),(c,d)).
- Texto normal entre comillas: "texto".
- Sin LaTeX, sin barras invertidas, sin delimitadores ($, backticks).`,
};

export const getPromptEscritura = (modo) =>
  `La imagen contiene una ecuación o expresión matemática escrita a mano.
${FORMATO[modo] || FORMATO.tex}

Transcribe exactamente lo escrito, sin resolver ni simplificar nada.
Devuelve SOLO el código, sin explicaciones ni comentarios.`;

// Quitar lo que el modelo añade a veces alrededor del código
export const limpiarRespuesta = (texto, modo = 'tex') => {
  let limpio = (texto || '').trim();
  limpio = limpio.replace(/^```[a-zA-Z]*\s*/, '').replace(/\s*```$/, '').trim();
  limpio = limpio.replace(/^(c[oó]digo|latex|asciimath|expresi[oó]n|ecuaci[oó]n|resultado|respuesta)\s*:\s*/i, '');
  limpio = limpio.replace(/^`+|`+$/g, '').trim();
  if (modo === 'tex') {
    // Delimitadores de LaTeX que no deben estar ($, $$, \[ \], \( \), equation)
    limpio = limpio.replace(/^\$+|\$+$/g, '');
    limpio = limpio.replace(/^\\\[\s*([\s\S]*?)\s*\\\]$/, '$1');
    limpio = limpio.replace(/^\\\(\s*([\s\S]*?)\s*\\\)$/, '$1');
    limpio = limpio.replace(/^\\begin\{(equation\*?|displaymath)\}\s*([\s\S]*?)\s*\\end\{\1\}$/, '$2');
  } else {
    // AsciiMath: una sola línea, sin delimitadores
    limpio = limpio.split('\n').map(l => l.trim()).filter(Boolean)[0] || '';
    limpio = limpio.replace(/^\$+|\$+$/g, '').replace(/^`+|`+$/g, '');
  }
  return limpio.trim();
};

// Enviar la imagen (PNG en base64, sin cabecera data:) a un modelo concreto
async function pedirAGemini(modelo, imagenBase64, modo, signal) {
  const respuesta = await fetch(`${API}/models/${modelo}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': getKeyGemini() },
    signal,
    body: JSON.stringify({
      contents: [{
        parts: [
          { inline_data: { mime_type: 'image/png', data: imagenBase64 } },
          { text: getPromptEscritura(modo) },
        ],
      }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 2048 },
    }),
  });
  if (!respuesta.ok) {
    let mensaje = `Error ${respuesta.status}`;
    try {
      const err = await respuesta.json();
      mensaje = err.error?.message || mensaje;
    } catch { /* respuesta sin JSON */ }
    if (respuesta.status === 400 && /api.?key/i.test(mensaje)) throw new Error('key_incorrecta');
    if (respuesta.status === 401 || respuesta.status === 403) throw new Error('key_incorrecta');
    const error = new Error(mensaje);
    error.delModelo = esErrorDelModelo(respuesta.status);
    throw error;
  }
  const datos = await respuesta.json();
  // Los modelos con razonamiento pueden devolver partes "thought": se ignoran
  const partes = datos.candidates?.[0]?.content?.parts || [];
  const texto = partes.filter(p => !p.thought && p.text).map(p => p.text).join('\n');
  const codigo = limpiarRespuesta(texto, modo);
  if (!codigo) throw new Error('respuesta_vacia');
  return codigo;
}

// Reconocer la imagen con el modelo elegido o, si está saturado, con los siguientes.
// Devuelve { codigo, modelo, fallidos: [modelos que fallaron] }.
// alProbar(modelo) avisa de cada modelo que se va a probar.
export async function reconocerManuscrito(imagenBase64, modo, signal, alProbar = () => {}) {
  if (!getKeyGemini()) throw new Error('sin_key');
  const fallidos = [];
  let ultimoError;
  for (const modelo of getModelosAProbar(getModeloGemini())) {
    alProbar(modelo);
    try {
      const codigo = await pedirAGemini(modelo, imagenBase64, modo, signal);
      return { codigo, modelo, fallidos };
    } catch (err) {
      if (!err.delModelo) throw err;
      fallidos.push(modelo);
      ultimoError = err;
    }
  }
  const error = new Error('modelos_saturados');
  error.fallidos = fallidos;
  error.detalle = ultimoError?.message || '';
  throw error;
}

// Rasterizar los trazos recortados a la zona escrita, en negro sobre blanco y sin
// deformar. Cada trazo es una lista de puntos {x, y} en píxeles CSS del canvas.
export function trazosAPngBase64(trazos, grosor) {
  const puntos = trazos.flat();
  if (puntos.length === 0) return '';
  const margen = 20 + grosor;
  const xMin = Math.min(...puntos.map(p => p.x)) - margen;
  const yMin = Math.min(...puntos.map(p => p.y)) - margen;
  const ancho = Math.max(...puntos.map(p => p.x)) + margen - xMin;
  const alto  = Math.max(...puntos.map(p => p.y)) + margen - yMin;
  // Lado mayor de 1024 px como mucho; más no compensa en latencia
  const escala = Math.min(2, 1024 / Math.max(ancho, alto));
  const lienzo = document.createElement('canvas');
  lienzo.width  = Math.round(ancho * escala);
  lienzo.height = Math.round(alto * escala);
  const ctx = lienzo.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  ctx.strokeStyle = '#000000';
  ctx.fillStyle = '#000000';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = grosor * escala;
  ctx.setTransform(escala, 0, 0, escala, -xMin * escala, -yMin * escala);
  trazos.forEach(trazo => dibujarTrazo(ctx, trazo, grosor));
  return lienzo.toDataURL('image/png').split(',')[1];
}

export function dibujarTrazo(ctx, trazo, grosor) {
  if (trazo.length === 1) { // un toque: punto
    ctx.beginPath();
    ctx.arc(trazo[0].x, trazo[0].y, grosor / 2, 0, 2 * Math.PI);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(trazo[0].x, trazo[0].y);
  for (let i = 1; i < trazo.length; i++) ctx.lineTo(trazo[i].x, trazo[i].y);
  ctx.stroke();
}
