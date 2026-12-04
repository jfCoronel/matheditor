import { useRef, useMemo, useEffect, useState, lazy, Suspense } from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import CodeMirror from '@uiw/react-codemirror';
import { StreamLanguage } from '@codemirror/language';
import { stex } from '@codemirror/legacy-modes/mode/stex';
import { autocompletion } from '@codemirror/autocomplete';
import { keymap, EditorView } from '@codemirror/view';
import { Prec } from '@codemirror/state';
import { solarizedLightInit, solarizedDarkInit } from '@uiw/codemirror-theme-solarized';
import { tags as t } from '@lezer/highlight';
import { EXAMPLES, ASCII_EXAMPLES } from '../data/examples';
import { makeLatexCompletionSource } from '../data/latexCompletions';
import { makeAsciimathCompletionSource } from '../data/asciimathCompletions';
import { asciimathLanguage } from '../data/asciimathMode';
import { Icon } from './Icon';

// El panel de escritura a mano se carga al abrirlo
const HandwritingPanel = lazy(() => import('./HandwritingPanel').then(m => ({ default: m.HandwritingPanel })));

const bracketStyle = { tag: t.bracket, color: '#CB4B16', fontWeight: '600' };

const themeDark  = solarizedDarkInit ({ styles: [bracketStyle] });
const themeLight = solarizedLightInit({ styles: [bracketStyle] });

export function LatexInput({ value, onChange, onRender, inputMode, onModeChange, dark, equationName, onEquationNameChange, focusRequest }) {
  const { t, lang } = useLanguage();
  const debounceRef = useRef(null);
  const onRenderRef = useRef(onRender);
  useEffect(() => { onRenderRef.current = onRender; }, [onRender]);

  const [handwriting, setHandwriting] = useState(false);
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef(null);
  useEffect(() => () => clearTimeout(copiedTimerRef.current), []);

  async function copyCode() {
    const text = (editorValueRef.current || '').trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Sin Clipboard API (contexto no seguro, permiso denegado): el método antiguo
      const area = document.createElement('textarea');
      area.value = text;
      area.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    setCopied(true);
    clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = setTimeout(() => setCopied(false), 1500);
  }

  const cmViewRef = useRef(null);
  function focusEditor() { setTimeout(() => cmViewRef.current?.focus(), 0); }

  // Al elegir una ecuación de un documento: el cursor al final del código, listo para
  // editar (después del render, cuando el editor ya tiene el código nuevo)
  useEffect(() => {
    if (!focusRequest) return;
    const timer = setTimeout(() => {
      const view = cmViewRef.current;
      if (!view) return;
      view.dispatch({ selection: { anchor: view.state.doc.length } });
      // El visor queda mucho más abajo: subir hasta el editor y la vista previa
      (view.dom.closest('.panels') ?? view.dom).scrollIntoView({ behavior: 'smooth', block: 'start' });
      view.focus();
    }, 50);
    return () => clearTimeout(timer);
  }, [focusRequest]);

  const latexExtensions = useMemo(() => [
    StreamLanguage.define(stex),
    EditorView.lineWrapping,   // el código largo se parte en líneas, sin barra horizontal
    autocompletion({ override: [makeLatexCompletionSource(lang)] }),
    Prec.highest(keymap.of([{
      key: 'Ctrl-Enter', mac: 'Cmd-Enter',
      run() { clearTimeout(debounceRef.current); onRenderRef.current(editorValueRef.current); return true; },
    }])),
  ], [lang]);

  const asciimathExtensions = useMemo(() => [
    asciimathLanguage,
    EditorView.lineWrapping,
    autocompletion({ override: [makeAsciimathCompletionSource(lang)] }),
    Prec.highest(keymap.of([{
      key: 'Ctrl-Enter', mac: 'Cmd-Enter',
      run() { clearTimeout(debounceRef.current); onRenderRef.current(editorValueRef.current); return true; },
    }])),
  ], [lang]);

  const editorValueRef = useRef(value);
  useEffect(() => { editorValueRef.current = value; }, [value]);

  function handleChange(val) {
    editorValueRef.current = val;
    onChange(val);
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => onRenderRef.current(val), 450);
  }

  const examples = inputMode === 'asciimath' ? ASCII_EXAMPLES : EXAMPLES;
  const placeholder = inputMode === 'asciimath' ? t.placeholderAsciimath : t.placeholderLatex;

  function handleExample(src, label) {
    onChange(src);
    clearTimeout(debounceRef.current);
    onRenderRef.current(src);
    if (label) onEquationNameChange(label);
  }

  return (
    <div className="panel">
      <div className="panel-label-row">
        <span className="panel-label" style={{ margin: 0 }}>{t.panelSource}</span>
        <div className="mode-toggle">
          <button
            className={`mode-btn${inputMode === 'tex' ? ' active' : ''}`}
            onClick={() => { onModeChange('tex'); focusEditor(); }}
          >LaTeX</button>
          <button
            className={`mode-btn${inputMode === 'asciimath' ? ' active' : ''}`}
            onClick={() => { onModeChange('asciimath'); focusEditor(); }}
          >ASCIIMath</button>
        </div>
        <label className="eq-name-control">
          <span>{t.equationName}</span>
          <input
            type="text"
            className="eq-name-input"
            value={equationName}
            onChange={e => onEquationNameChange(e.target.value)}
            placeholder={t.equationNamePlaceholder}
          />
        </label>
        <button
          className="hw-open-btn"
          title={t.hwOpen}
          aria-label={t.hwOpen}
          onClick={() => setHandwriting(true)}
        >
          <Icon name="writing" />
          <span>{t.hwOpenShort}</span>
        </button>
        <button
          className={`copy-btn${copied ? ' copied' : ''}`}
          title={copied ? t.copied : t.copyCode(inputMode === 'asciimath' ? 'AsciiMath' : 'LaTeX')}
          aria-label={t.copyCode(inputMode === 'asciimath' ? 'AsciiMath' : 'LaTeX')}
          disabled={!value.trim()}
          onClick={copyCode}
        >
          <Icon name={copied ? 'check' : 'copy'} />
        </button>
        <button
          className="clear-btn"
          title={t.clearContent}
          onClick={() => { onChange(''); clearTimeout(debounceRef.current); onRenderRef.current(''); focusEditor(); }}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 6h18"/>
            <path d="M8 6V4h8v2"/>
            <path d="M19 6l-.867 12.142A2 2 0 0 1 16.138 20H7.862a2 2 0 0 1-1.995-1.858L5 6"/>
            <line x1="10" y1="11" x2="10" y2="17"/>
            <line x1="14" y1="11" x2="14" y2="17"/>
          </svg>
        </button>
        <select
          className="ex-select"
          value=""
          onChange={e => {
            const ex = examples.find(ex => ex.src === e.target.value);
            if (ex) handleExample(ex.src, ex.label);
          }}
        >
          <option value="" disabled>{t.examplesPlaceholder}</option>
          {examples.map(ex => (
            <option key={ex.label} value={ex.src}>{ex.label}</option>
          ))}
        </select>
      </div>
      <CodeMirror
        value={value}
        onChange={handleChange}
        onCreateEditor={(view) => { cmViewRef.current = view; }}
        theme={dark ? themeDark : themeLight}
        extensions={inputMode === 'asciimath' ? asciimathExtensions : latexExtensions}
        basicSetup={{
          lineNumbers: false,
          foldGutter: false,
          dropCursor: false,
          allowMultipleSelections: false,
          indentOnInput: false,
          highlightActiveLine: false,
          highlightSelectionMatches: false,
        }}
        className="cm-latex-editor"
        placeholder={placeholder}
      />
      {handwriting && (
        <Suspense fallback={null}>
        <HandwritingPanel
          inputMode={inputMode}
          onAccept={code => { handleExample(code); focusEditor(); }}
          onClose={() => setHandwriting(false)}
        />
        </Suspense>
      )}
    </div>
  );
}
