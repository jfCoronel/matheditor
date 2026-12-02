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

// Botón de copiar que confirma con un ✓ durante un momento
function CopyButton({ icon, label, title, onCopy, disabled }) {
  const [done, setDone] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function handleClick() {
    if (await onCopy()) {
      setDone(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setDone(false), 1500);
    }
  }

  return (
    <button className="act-btn" onClick={handleClick} title={title} disabled={disabled}>
      <Icon name={done ? 'check' : icon} />
      {label}
    </button>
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
      <button className="act-btn primary" onClick={onDownloadSvg} data-shortcut={downloadShortcut}>
        <Icon name="download" />
        {t.downloadSvg}
      </button>
      <button className="act-btn" onClick={onDownloadPng} title={t.downloadPngTitle} disabled={!canExport}>
        <Icon name="download" />
        PNG
      </button>
      <CopyButton icon="copy" label={t.copySvg} title={t.copySvgTitle}
                  onCopy={onCopySvg} disabled={!canExport} />
      <CopyButton icon="photo" label={t.copyPng} title={t.copyPngTitle}
                  onCopy={onCopyPng} disabled={!canExport} />
      <CopyButton icon="math-function" label={t.copyMathml} title={t.copyMathmlTitle}
                  onCopy={onCopyMathml} disabled={!canExport} />
      <span className="actions-spacer" />
      <DisplaySelector display={display} onDisplayChange={onDisplayChange} />
      <ColorInput color={color} onColorChange={onColorChange} />
      <FontSelector font={font} onFontChange={onFontChange} />
      <FontSizeInput fontSize={fontSize} onFontSizeChange={onFontSizeChange} />
    </div>
  );
}
