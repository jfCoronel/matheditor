import { useState, useEffect, useRef } from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import { Icon } from './Icon';

function mjFonts(t) {
  return [
    { value: '',                 label: `New CM (${t.fontDefault})` },
    { value: 'mathjax-tex',     label: `TeX (${t.fontClassic})` },
    { value: 'mathjax-stix2',   label: 'STIX2' },
    { value: 'mathjax-termes',  label: 'Termes (Times)' },
    { value: 'mathjax-pagella', label: 'Pagella (Palatino)' },
    { value: 'mathjax-asana',   label: 'Asana' },
    { value: 'mathjax-bonum',   label: 'Bonum (Bookman)' },
    { value: 'mathjax-schola',  label: 'Schola' },
    { value: 'mathjax-dejavu',  label: 'DejaVu' },
    { value: 'mathjax-fira',    label: 'Fira (Sans)' },
    { value: 'mathjax-modern',  label: 'Latin Modern' },
  ];
}

function FontSizeInput({ fontSize, onFontSizeChange }) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState(String(fontSize));
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    setDraft(String(fontSize));
    setInvalid(false);
  }, [fontSize]);

  function commit(raw) {
    const n = parseInt(raw, 10);
    if (isNaN(n) || n < 6 || n > 72) {
      setInvalid(true);
      setDraft(String(fontSize));
      setTimeout(() => setInvalid(false), 1200);
    } else {
      setInvalid(false);
      onFontSizeChange(n);
    }
  }

  return (
    <label className="font-size-control">
      <span>{t.fontSize}</span>
      <input
        type="text"
        inputMode="numeric"
        className={`font-size-input${invalid ? ' font-size-invalid' : ''}`}
        value={draft}
        onChange={e => { setDraft(e.target.value); setInvalid(false); }}
        onBlur={e => commit(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') { e.target.blur(); } }}
      />
      <span>pt</span>
    </label>
  );
}

function FontSelector({ font, onFontChange }) {
  const { t } = useLanguage();
  const fonts = mjFonts(t);
  return (
    <label className="font-size-control">
      <span>{t.fontFace}</span>
      <select
        className="font-select"
        value={font}
        onChange={e => onFontChange(e.target.value)}
      >
        {fonts.map(f => (
          <option key={f.value} value={f.value}>{f.label}</option>
        ))}
      </select>
    </label>
  );
}

const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);
const downloadShortcut = isMac ? '⌘S' : 'Ctrl+S';

// Botón con un desplegable pegado para elegir el formato (SVG por defecto).
// `formats` = [{ value, label, title, action }]; si la acción devuelve true (las de
// copiar), el icono pasa a ✓ durante un momento.
function SplitButton({ icon, label, formats, primary, disabled, shortcutFor }) {
  const { t } = useLanguage();
  const [format, setFormat] = useState(formats[0].value);
  const [done, setDone] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const current = formats.find(f => f.value === format) ?? formats[0];

  async function handleClick() {
    if (await current.action()) {
      setDone(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setDone(false), 1500);
    }
  }

  return (
    <span className={`split-btn${primary ? ' primary' : ''}`}>
      <button className={`act-btn${primary ? ' primary' : ''}`} onClick={handleClick}
              title={current.title} disabled={disabled}
              data-shortcut={shortcutFor?.[current.value]}>
        <Icon name={done ? 'check' : icon} />
        {label}
      </button>
      <select className="split-select" value={format} disabled={disabled}
              aria-label={t.formatLabel(label)} title={current.title}
              onChange={e => setFormat(e.target.value)}>
        {formats.map(f => <option key={f.value} value={f.value} title={f.title}>{f.label}</option>)}
      </select>
    </span>
  );
}

function DisplaySelector({ display, onDisplayChange }) {
  const { t } = useLanguage();
  return (
    <label className="font-size-control" title={t.styleTitle}>
      <span>{t.styleLabel}</span>
      <select
        className="font-select"
        value={display ? 'display' : 'inline'}
        onChange={e => onDisplayChange(e.target.value === 'display')}
      >
        <option value="display">{t.styleDisplay}</option>
        <option value="inline">{t.styleInline}</option>
      </select>
    </label>
  );
}

// El color se aplica al soltar el selector (onBlur/change nativo), no en cada
// movimiento: cada cambio vuelve a componer la ecuación con MathJax.
function ColorInput({ color, onColorChange }) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState(color);
  useEffect(() => setDraft(color), [color]);
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    const commit = () => onColorChange(el.value);
    el.addEventListener('change', commit);
    return () => el.removeEventListener('change', commit);
  }, [onColorChange]);

  return (
    <label className="font-size-control" title={t.colorTitle}>
      <span>{t.colorLabel}</span>
      <input ref={ref} type="color" className="color-input" value={draft}
             onChange={e => setDraft(e.target.value)} />
    </label>
  );
}

export function ActionButtons({
  onDownloadSvg, onDownloadPng, onCopySvg, onCopyPng, onCopyMathml, canExport,
  fontSize, onFontSizeChange, font, onFontChange, color, onColorChange, display, onDisplayChange,
}) {
  const { t } = useLanguage();
  return (
    <div className="actions">
      <SplitButton icon="download" label={t.download} primary disabled={!canExport}
        shortcutFor={{ svg: downloadShortcut }}
        formats={[
          { value: 'svg', label: 'SVG', title: t.downloadSvgTitle, action: onDownloadSvg },
          { value: 'png', label: 'PNG', title: t.downloadPngTitle, action: onDownloadPng },
        ]} />
      <SplitButton icon="copy" label={t.copy} disabled={!canExport}
        formats={[
          { value: 'svg',    label: 'SVG',    title: t.copySvgTitle,    action: onCopySvg },
          { value: 'png',    label: 'PNG',    title: t.copyPngTitle,    action: onCopyPng },
          { value: 'mathml', label: 'MathML', title: t.copyMathmlTitle, action: onCopyMathml },
        ]} />
      <span className="actions-spacer" />
      <DisplaySelector display={display} onDisplayChange={onDisplayChange} />
      <ColorInput color={color} onColorChange={onColorChange} />
      <FontSelector font={font} onFontChange={onFontChange} />
      <FontSizeInput fontSize={fontSize} onFontSizeChange={onFontSizeChange} />
    </div>
  );
}
