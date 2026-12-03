import { useState, useEffect, useRef } from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import { Icon } from './Icon';

// Paleta de GNOME, la que muestra el selector GTK en Linux: una columna por tono
// y, de arriba abajo, de más claro a más oscuro. Se recorre por filas en el DOM.
const COLUMNS = [
  ['#99c1f1', '#62a0ea', '#3584e4', '#1c71d8', '#1a5fb4'],  // azul
  ['#8ff0a4', '#57e389', '#33d17a', '#2ec27e', '#26a269'],  // verde
  ['#f9f06b', '#f8e45c', '#f6d32d', '#f5c211', '#e5a50a'],  // amarillo
  ['#ffbe6f', '#ffa348', '#ff7800', '#e66100', '#c64600'],  // naranja
  ['#f66151', '#ed333b', '#e01b24', '#c01c28', '#a51d2d'],  // rojo
  ['#dc8add', '#c061cb', '#9141ac', '#813d9c', '#613583'],  // morado
  ['#cdab8f', '#b5835a', '#986a44', '#865e3c', '#63452c'],  // marrón
  ['#ffffff', '#f6f5f4', '#deddda', '#c0bfbc', '#9a9996'],  // claros
  ['#77767b', '#5e5c64', '#3d3846', '#241f31', '#000000'],  // oscuros
];
const NCOLS = COLUMNS.length;
const NROWS = COLUMNS[0].length;
// ✓ blanco sobre colores oscuros y casi negro sobre claros
const isLight = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 160;
};
const SWATCHES = Array.from({ length: NROWS }, (_, r) => COLUMNS.map(col => col[r])).flat();

/**
 * Selector de color igual en todos los sistemas: un desplegable con la paleta y,
 * debajo, «Otro color…», que abre el selector del sistema (en Mac, el panel de
 * colores de macOS; en Linux, el de GTK; en Windows, el de Windows).
 */
export function ColorPicker({ color, onColorChange }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const rootRef   = useRef(null);
  const nativeRef = useRef(null);
  const gridRef   = useRef(null);
  const current   = color.toLowerCase();
  const inPalette = SWATCHES.includes(current);

  // Cerrar al hacer clic fuera o con Escape
  useEffect(() => {
    if (!open) return;
    const onDown = e => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    const onKey  = e => {
      if (e.key === 'Escape') { setOpen(false); rootRef.current?.querySelector('.color-trigger')?.focus(); }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  // Al abrir, el foco va al color actual (o al primero) para usar las flechas
  useEffect(() => {
    if (!open) return;
    const idx = Math.max(0, SWATCHES.indexOf(current));
    gridRef.current?.children[idx]?.focus();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // El selector del sistema avisa con 'change' al cerrarse o soltar, no en cada
  // movimiento: cada cambio vuelve a componer la ecuación con MathJax.
  useEffect(() => {
    const el = nativeRef.current;
    const commit = () => onColorChange(el.value);
    el.addEventListener('change', commit);
    return () => el.removeEventListener('change', commit);
  }, [onColorChange]);

  function choose(c) {
    setOpen(false);
    if (c !== current) onColorChange(c);
  }

  function openNative() {
    setOpen(false);
    const el = nativeRef.current;
    el.value = current;
    try { el.showPicker(); } catch { el.click(); }
  }

  function onGridKey(e) {
    const i = SWATCHES.indexOf(document.activeElement?.dataset.color);
    if (i < 0) return;
    const r = Math.floor(i / NCOLS), c = i % NCOLS;
    const move = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key];
    if (!move) return;
    e.preventDefault();
    const nr = (r + move[0] + NROWS) % NROWS, nc = (c + move[1] + NCOLS) % NCOLS;
    gridRef.current.children[nr * NCOLS + nc]?.focus();
  }

  return (
    <div className="font-size-control color-picker" ref={rootRef}>
      <span>{t.colorLabel}</span>
      <button type="button" className="color-trigger" title={t.colorTitle}
              aria-label={`${t.colorLabel}: ${current}`} aria-haspopup="true" aria-expanded={open}
              onClick={() => setOpen(o => !o)}>
        <span className="color-swatch-fill" style={{ background: current }} />
      </button>
      {/* Fuera del desplegable para que siga montado mientras el selector del sistema está abierto */}
      <input ref={nativeRef} type="color" className="color-native" tabIndex={-1} aria-hidden="true"
             defaultValue={current} />

      {open && (
        <div className="color-popover" role="dialog" aria-label={t.colorTitle}>
          <div className="color-grid" ref={gridRef} onKeyDown={onGridKey}
               style={{ gridTemplateColumns: `repeat(${NCOLS}, 1fr)` }}>
            {SWATCHES.map(c => (
              <button key={c} type="button" data-color={c} title={c} aria-label={c}
                      aria-pressed={c === current}
                      className={`color-swatch${c === current ? ' selected' : ''}`}
                      style={{ background: c, color: isLight(c) ? '#241f31' : '#fff' }}
                      onClick={() => choose(c)}>
                {c === current && <Icon name="check" />}
              </button>
            ))}
          </div>
          <button type="button" className="color-other" onClick={openNative}>
            {!inPalette && <span className="color-swatch selected small" style={{ background: current }} />}
            {t.colorOther}
          </button>
        </div>
      )}
    </div>
  );
}
