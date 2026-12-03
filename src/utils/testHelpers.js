// Ayudas para los tests (no es un archivo de tests: no termina en .test.js)

// PNG con bloques tEXt hechos a mano (el lector no comprueba el CRC); el Blob de
// jsdom no tiene arrayBuffer() y no se pueden usar las funciones de svgUtils.
export function pngWith(texts) {
  const enc = new TextEncoder();
  const chunk = (type, data) => {
    const out = new Uint8Array(12 + data.length);
    new DataView(out.buffer).setUint32(0, data.length);
    out.set(enc.encode(type), 4);
    out.set(data, 8);
    return out;
  };
  const parts = [Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', new Uint8Array(13))];
  for (const [k, v] of Object.entries(texts)) parts.push(chunk('tEXt', enc.encode(`${k}\0${v}`)));
  parts.push(chunk('IEND', new Uint8Array(0)));
  return Uint8Array.from(parts.flatMap(p => [...p]));
}

