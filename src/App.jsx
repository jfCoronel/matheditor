import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import InstallPrompt from './components/InstallPrompt';
import { LatexInput } from './components/LatexInput';
import { Preview } from './components/Preview';
import { DropZone } from './components/DropZone';
import { ConvertDoc } from './components/ConvertDoc';
import { SvgPicker } from './components/SvgPicker';
import { DocEditBar, VIEWER_KINDS } from './components/DocEditBar';
import { DocViewer } from './components/DocViewer';
import { EXAMPLES } from './data/examples';
import { buildExportSvg, applyPtDimensions, injectFilenameInSvg, equationPng, DEFAULT_COLOR } from './utils/svgUtils';
import { extractSvgsFromDoc, readImageFile, isSvgFile, isPngFile, DOC_EXTENSIONS } from './utils/docUtils';
import { copyEquationSvg, copyEquationPng, copyEquationMathml } from './utils/clipboard';
import { useMathJax } from './hooks/useMathJax';
import { keepFontOffline } from './utils/offlineFonts';
import { setMathJaxFont } from './utils/mathjaxFont';
import { useDocSession } from './hooks/useDocSession';
import { geometry } from './utils/mathRender';
import { useLanguage } from './i18n/LanguageContext';
import { errorText } from './utils/appError';

export default function App() {
  const { t } = useLanguage();
  const [latexInput,       setLatexInput]      = useState('');
  const [currentSvgString, setCurrentSvgString] = useState('');
  const [currentLatex,     setCurrentLatex]    = useState('');
  const [previewSvgHtml,   setPreviewSvgHtml]  = useState('');
  const [previewError,     setPreviewError]    = useState('');
  const [status,           setStatusState]     = useState({ message: '', type: '' });
  const [svgPicker,        setSvgPicker]       = useState([]);
  const [viewerFailed,     setViewerFailed]    = useState(null);   // drawn del documento que el visor no pudo pintar: se elige en la lista
  const [layout,           setLayout]          = useState(() => {
    try { return localStorage.getItem('layout') === 'vertical' ? 'vertical' : 'horizontal'; } catch { return 'horizontal'; }
  });
  const toggleLayout = () => setLayout(l => {
    const next = l === 'horizontal' ? 'vertical' : 'horizontal';
    try { localStorage.setItem('layout', next); } catch { /* sin almacenamiento */ }
    return next;
  });
  const [focusRequest,     setFocusRequest]    = useState(0);      // al cambiar, el cursor va al campo Fuente
  const [fontSize,         setFontSize]        = useState(12);
  const [inputMode,        setInputMode]       = useState('tex');
  const [equationName,     setEquationName]    = useState('');
  const [color,            setColor]           = useState(DEFAULT_COLOR);
  const [display,          setDisplay]         = useState(true);

  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  const toggleDark = useCallback(() => setDark(d => !d), []);

  const [font, setFont] = useState(() => localStorage.getItem('mj-font') || '');

  const mjReady          = useMathJax();
  const initialised      = useRef(false);
  const fontSizeRef      = useRef(12);
  const fontRef          = useRef(font);
  const latexInputRef    = useRef('');
  const inputModeRef     = useRef('tex');
  const renderIdRef      = useRef(0);
  const handleDownloadRef  = useRef(null);
  const isDownloadingRef   = useRef(false);
  const loadedFilenameRef  = useRef(null);
  const equationNameRef    = useRef('');
  const lastSvgElRef       = useRef(null);
  const colorRef           = useRef(DEFAULT_COLOR);
  const displayRef         = useRef(true);
  const docFlushRef        = useRef(null);   // espera a que la sesión de documento esté guardada
  // SVG exportable y su código en el momento de calcularlos, sin esperar al render:
  // al guardar en un documento justo después de componer, el estado aún no está al día
  const exportRef          = useRef({ svg: '', latex: '' });

  // Lo que buildExportSvg necesita además de la fórmula, leído siempre de los refs
  const exportSvg = (svgEl, formula, pt = fontSizeRef.current) => buildExportSvg(
    svgEl, formula, pt, inputModeRef.current, fontRef.current, equationNameRef.current,
    { color: colorRef.current, display: displayRef.current });

  useEffect(() => { fontRef.current = font; }, [font]);

  const setStatus = useCallback((message, type = '') => {
    setStatusState({ message, type });
  }, []);

  // okMessage sustituye a «Renderizado» si sale bien (p. ej. «Fórmula recuperada»)
  const renderLatex = useCallback(async (latex, pt = fontSizeRef.current, okMessage = null) => {
    const trimmed = latex.trim();
    const myId = ++renderIdRef.current;

    if (!trimmed) {
      setPreviewSvgHtml('');
      setPreviewError('');
      exportRef.current = { svg: '', latex: '' };
      setCurrentSvgString('');
      setCurrentLatex('');
      setStatus('');
      return;
    }

    if (!window.MathJax?.tex2svgPromise) {
      setStatus(t.mathJaxNotReady, '');
      return;
    }

    try {
      const renderFn = inputModeRef.current === 'asciimath'
        ? window.MathJax.asciimath2svgPromise
        : window.MathJax.tex2svgPromise;
      if (!renderFn) { setStatus(t.mathJaxNotReady, ''); return; }

      const container = await renderFn.call(window.MathJax, trimmed, { display: displayRef.current });
      if (renderIdRef.current !== myId) return;

      if (container.querySelector('[data-mml-node="merror"]')) {
        throw new Error(
          inputModeRef.current === 'asciimath'
            ? t.invalidAsciimath
            : t.invalidLatex
        );
      }

      const svgEl = container.querySelector('svg');
      if (!svgEl) throw new Error(t.noSvgGenerated);

      lastSvgElRef.current = svgEl;
      exportRef.current = { svg: exportSvg(svgEl, trimmed, pt), latex: trimmed };
      setCurrentLatex(trimmed);
      setCurrentSvgString(exportRef.current.svg);

      const preview = svgEl.cloneNode(true);
      applyPtDimensions(preview, pt);
      preview.style.cssText = 'max-width:100%; height:auto;';
      // Negro es el valor por defecto: en la vista previa se deja el color del tema
      if (colorRef.current !== DEFAULT_COLOR) preview.style.color = colorRef.current;
      setPreviewSvgHtml(preview.outerHTML);
      setPreviewError('');

      setStatus(okMessage ?? t.rendered(trimmed.length), 'ok');
    } catch (e) {
      if (renderIdRef.current !== myId) return;
      setPreviewSvgHtml('');
      setPreviewError(errorText(e, t));
      exportRef.current = { svg: '', latex: '' };
      setCurrentSvgString('');
      setStatus(errorText(e, t), 'err');
    }
  }, [setStatus, t]);

  useEffect(() => {
    if (mjReady && !initialised.current) {
      initialised.current = true;
      let src = EXAMPLES[0].src;
      let okMessage = null;
      const saved = localStorage.getItem('mj-restore');
      if (saved) {
        try {
          const { formula, mode, fontSize: savedFontSize, name: savedName,
                  color: savedColor, display: savedDisplay, status: savedStatus } = JSON.parse(saved);
          localStorage.removeItem('mj-restore');
          if (mode && mode !== 'tex') {
            inputModeRef.current = mode;
            setInputMode(mode);
          }
          if (savedFontSize && savedFontSize > 0) {
            fontSizeRef.current = savedFontSize;
            setFontSize(savedFontSize);
          }
          if (savedName) {
            equationNameRef.current = savedName;
            setEquationName(savedName);
          }
          if (savedColor) {
            colorRef.current = savedColor;
            setColor(savedColor);
          }
          if (savedDisplay === false) {
            displayRef.current = false;
            setDisplay(false);
          }
          src = formula;
          if (typeof savedStatus === 'string') okMessage = savedStatus;
        } catch { /* ignore */ }
      }
      latexInputRef.current = src;
      setLatexInput(src);
      renderLatex(src, undefined, okMessage);
    }
  }, [mjReady, renderLatex]);

  // La fuente elegida, también sin conexión (la de por defecto ya viene guardada)
  useEffect(() => {
    if (mjReady && font) keepFontOffline(font);
  }, [mjReady, font]);

  // okMessage: mensaje que mostrar cuando la página vuelva a cargar con la nueva fuente
  // Cambia la fuente sin recargar la página (setMathJaxFont) y vuelve a componer la
  // ecuación con ella. Si MathJax no lo permitiera, se recarga como antes: la
  // ecuación viaja en 'mj-restore' y la edición del documento se puede reanudar.
  // -> true si cambió sin recargar
  const switchFont = useCallback(async (newFont) => {
    try {
      await setMathJaxFont(newFont);
    } catch (e) {
      console.error(e);
      if (latexInputRef.current.trim()) {
        localStorage.setItem('mj-restore', JSON.stringify({
          formula: latexInputRef.current, mode: inputModeRef.current, fontSize: fontSizeRef.current,
          name: equationNameRef.current, color: colorRef.current, display: displayRef.current,
        }));
      }
      localStorage.setItem('mj-font', newFont);
      await docFlushRef.current?.();
      window.location.reload();
      return false;
    }
    localStorage.setItem('mj-font', newFont);
    fontRef.current = newFont;      // ya, para los metadatos de lo que se componga ahora
    setFont(newFont);
    return true;
  }, []);

  const handleFontChange = useCallback(async (newFont) => {
    setStatus(t.fontLoading, '');
    if (await switchFont(newFont)) renderLatex(latexInputRef.current);
  }, [switchFont, renderLatex, setStatus, t]);

  const handleFontSizeChange = useCallback((pt) => {
    fontSizeRef.current = pt;
    setFontSize(pt);
    if (latexInputRef.current.trim()) renderLatex(latexInputRef.current, pt);
  }, [renderLatex]);

  const handleEquationNameChange = useCallback((name) => {
    equationNameRef.current = name;
    setEquationName(name);
    if (lastSvgElRef.current && currentLatex) {
      exportRef.current = { svg: exportSvg(lastSvgElRef.current, currentLatex), latex: currentLatex };
      setCurrentSvgString(exportRef.current.svg);
    }
  }, [currentLatex]);

  const handleColorChange = useCallback((c) => {
    colorRef.current = c;
    setColor(c);
    if (latexInputRef.current.trim()) renderLatex(latexInputRef.current);
  }, [renderLatex]);

  const handleDisplayChange = useCallback((d) => {
    displayRef.current = d;
    setDisplay(d);
    if (latexInputRef.current.trim()) renderLatex(latexInputRef.current);
  }, [renderLatex]);

  const handleModeChange = useCallback((mode) => {
    inputModeRef.current = mode;
    setInputMode(mode);
    latexInputRef.current = '';
    setLatexInput('');
    setPreviewSvgHtml('');
    setPreviewError('');
    exportRef.current = { svg: '', latex: '' };
    setCurrentSvgString('');
    setCurrentLatex('');
    setStatus('');
    equationNameRef.current = '';
    setEquationName('');
  }, []);

  // format: 'svg' | 'png'. El nombre del SVG es el que se guarda en sus metadatos;
  // el PNG toma el mismo con otra extensión y no lo cambia.
  const handleDownload = useCallback(async (format = 'svg') => {
    if (isDownloadingRef.current) return;
    if (!currentSvgString) { setStatus(t.nothingToDownload, 'err'); return; }
    isDownloadingRef.current = true;

    const ext = format === 'png' ? '.png' : '.svg';
    const withExt = n => n.replace(/\.(svg|png)$/i, '') + ext;

    const safeFromName = equationNameRef.current.trim()
      .replace(/[^a-zA-Z0-9]/g, '_')
      .substring(0, 40)
      .replace(/_+$/g, '');

    const safeFromLatex = currentLatex
      .replace(/[^a-zA-Z0-9]/g, '_')
      .substring(0, 30)
      .replace(/_+$/g, '') || t.defaultEquationName;

    const suggestedName = withExt(loadedFilenameRef.current ?? `eq_${safeFromName || safeFromLatex}`);

    const makeBlob = async (name) => format === 'png'
      ? equationPng(currentSvgString, currentLatex)
      : new Blob([injectFilenameInSvg(currentSvgString, name)], { type: 'image/svg+xml' });

    const download = (blob, name) => {
      const a    = document.createElement('a');
      a.href     = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    };

    const done = (name) => {
      if (format === 'svg') loadedFilenameRef.current = name;
      setStatus(t.downloaded(name), 'ok');
    };

    // showSaveFilePicker shows a native "Save As" dialog on Chrome/Edge.
    // Safari declares the API but doesn't prompt for a filename, so we skip it there.
    const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);

    try {
      if (window.showSaveFilePicker && !isSafari) {
        try {
          const handle = await window.showSaveFilePicker({
            suggestedName,
            types: [format === 'png'
              ? { description: 'PNG Image', accept: { 'image/png': ['.png'] } }
              : { description: 'SVG Image', accept: { 'image/svg+xml': ['.svg'] } }],
          });
          const blob = await makeBlob(handle.name);
          try {
            const writable = await handle.createWritable();
            await writable.write(blob);
            await writable.close();
          } catch {
            download(blob, handle.name);
          }
          done(handle.name);
        } catch (e) {
          if (e.name !== 'AbortError') setStatus(errorText(e, t), 'err');
        }
      } else {
        const userInput = window.prompt(t.saveAsPrompt, suggestedName);
        if (userInput === null) return;
        const chosen = withExt(userInput.trim() || suggestedName);
        download(await makeBlob(chosen), chosen);
        done(chosen);
      }
    } catch (e) {
      setStatus(errorText(e, t), 'err');
    } finally {
      isDownloadingRef.current = false;
    }
  }, [currentSvgString, currentLatex, setStatus, t]);

  // Devuelven true si se copió, para que el botón lo confirme
  const copyWith = useCallback(async (copy, okMessage) => {
    if (!currentSvgString) { setStatus(t.nothingToDownload, 'err'); return false; }
    try {
      await copy();
      setStatus(okMessage, 'ok');
      return true;
    } catch (e) {
      setStatus(e.message === 'unsupported' ? t.copyUnsupported : t.copyFailed(errorText(e, t)), 'err');
      return false;
    }
  }, [currentSvgString, setStatus, t]);

  const handleCopySvg = useCallback(() => copyWith(
    () => copyEquationSvg(currentSvgString), t.copiedSvg,
  ), [copyWith, currentSvgString, t]);

  const handleCopyPng = useCallback(() => copyWith(
    () => copyEquationPng(currentSvgString, currentLatex), t.copiedPng,
  ), [copyWith, currentSvgString, currentLatex, t]);

  const handleCopyMathml = useCallback(() => copyWith(
    () => copyEquationMathml(currentLatex, inputModeRef.current, displayRef.current), t.copiedMathml,
  ), [copyWith, currentLatex, t]);

  handleDownloadRef.current = handleDownload;

  useEffect(() => {
    function onKeyDown(e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        handleDownloadRef.current?.('svg');
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Ecuación actual tal como se escribe en un documento al editarlo
  const buildDocEquation = useCallback(async () => {
    const { svg, latex } = exportRef.current;
    if (!svg || !lastSvgElRef.current) return null;
    const png = await equationPng(svg, latex);
    return {
      svg,
      png: new Uint8Array(await png.arrayBuffer()),
      ...geometry(lastSvgElRef.current.getAttribute('viewBox'), fontSizeRef.current),
      source: latex,
      name: equationNameRef.current,
    };
  }, []);

  const doc = useDocSession({ t, setStatus, buildEquation: buildDocEquation });
  docFlushRef.current = doc.flush;

  // ¿Tiene la ecuación del editor cambios que no están en el documento? Se compara
  // con los metadatos de la ecuación tal como está guardada en él.
  const docDirty = () => {
    const s = doc.current();
    const p = s?.equations.find(e => e.index === s.index)?.parsed;
    if (!p) return false;
    return latexInputRef.current.trim() !== p.formula.trim()
      || inputModeRef.current   !== p.mode
      || fontSizeRef.current    !== (p.fontSize ?? 12)
      || colorRef.current       !== (p.color ?? DEFAULT_COLOR)
      || displayRef.current     !== (p.display ?? true)
      || fontRef.current        !== (p.fontFamily ?? '')
      || equationNameRef.current.trim() !== (p.name ?? '');
  };

  // Antes de dejar una ecuación (elegir otra o cerrar), sus cambios se guardan en
  // el documento: si no, se perderían sin aviso. -> false si hay que quedarse.
  const saveDocChanges = async () => {
    clearTimeout(autoSaveRef.current);
    if (!docDirty()) return true;
    // Lo escrito en los últimos 450 ms aún no se ha compuesto: componerlo ya
    if (latexInputRef.current.trim() !== exportRef.current.latex) await renderLatex(latexInputRef.current);
    if (!exportRef.current.svg) return window.confirm(t.docDiscardInvalid);
    return doc.apply();
  };

  // Elegir una ecuación del documento: se carga en el editor y el cursor queda en el
  // campo Fuente, listo para escribir. La que ya se está editando no se vuelve a
  // cargar (se perdería lo escrito que aún no se ha guardado).
  const selectDocItem = async (item) => {
    if (item.index !== doc.session?.index) {
      if (doc.session?.index != null && !(await saveDocChanges())) return;
      doc.select(item);      // antes de cargarla: puede recargar la página
      loadPickerItem(item);
    }
    setFocusRequest(n => n + 1);
  };

  const closeDoc = async () => {
    if (await saveDocChanges()) { setPlacing(false); doc.close(); }
  };

  // Ecuación nueva: primero se elige en el visor dónde va (placing) y después se
  // escribe allí la del editor, como ecuación aparte y sin nombre; queda elegida
  // para seguir escribiéndola. Lo pendiente de la que se editaba se guarda antes.
  const [placing, setPlacing] = useState(false);
  const startInsert = async () => {
    if (!(await saveDocChanges())) return;
    setPlacing(true);
    setStatus(t.docPlaceHint, '');
  };
  const placeDoc = async (place) => {
    setPlacing(false);
    clearTimeout(autoSaveRef.current);
    doc.select({ index: null });   // los cambios de abajo ya no son de la que se editaba
    equationNameRef.current = '';
    setEquationName('');
    displayRef.current = true;
    setDisplay(true);
    await renderLatex(latexInputRef.current);
    if (!exportRef.current.svg) { setStatus(t.docInsertNothing, 'err'); return; }
    if (await doc.insert(place)) setFocusRequest(n => n + 1);
  };

  // Borrar la ecuación que se edita. Lo que tenga sin guardar da igual: se va.
  const deleteDoc = async () => {
    clearTimeout(autoSaveRef.current);
    await doc.remove();
  };

  // Guardado automático: tras cada composición correcta que difiere del documento,
  // se guarda a los 1,2 s si no ha habido otra entretanto (unos 2 s tras la última
  // tecla, contando la espera de la vista previa). Varios guardados de la misma
  // ecuación son un solo paso de «Deshacer».
  const autoSaveRef = useRef(null);
  useEffect(() => {
    clearTimeout(autoSaveRef.current);
    const s = doc.current();
    if (!s || s.index == null || s.stale || !currentSvgString || !docDirty()) return;
    autoSaveRef.current = setTimeout(function fire() {
      if (doc.isBusy()) { autoSaveRef.current = setTimeout(fire, 500); return; }
      // Lo escrito va por delante de la vista previa: su composición lo volverá a programar
      if (latexInputRef.current.trim() !== exportRef.current.latex || !exportRef.current.svg) return;
      if (docDirty()) doc.apply({ quiet: true });
    }, 1200);
    return () => clearTimeout(autoSaveRef.current);
  }, [currentSvgString, doc.session?.index, doc.session?.equations, doc.session?.stale]); // eslint-disable-line react-hooks/exhaustive-deps

  // Deshacer: primero se guarda lo pendiente (es el último cambio), y después se carga
  // en el editor la versión recuperada; si no, el guardado automático volvería a
  // escribir lo que se acaba de deshacer.
  const undoDoc = async () => {
    if (!(await saveDocChanges())) return;
    const s = await doc.undo();
    const item = s?.equations.find(e => e.index === s.index);
    if (item) loadPickerItem(item, t.docUndoneStep(s.name, s.history.length));
  };

  // Con un documento abierto, sus ecuaciones están siempre a la vista: en el propio
  // documento (.docx y .odt) o en una lista (el resto, o si el visor falla)
  const docItems = useMemo(() => {
    const s = doc.session;
    return s ? s.equations.map(e => ({ ...e, editing: e.index === s.index, modified: s.modified.includes(e.index) })) : [];
  }, [doc.session?.equations, doc.session?.index, doc.session?.modified]); // eslint-disable-line react-hooks/exhaustive-deps
  const showViewer = !!doc.session && VIEWER_KINDS.has(doc.session.kind) && viewerFailed !== doc.session.drawn;

  // Estado del guardado para la barra
  const docSaveState = (() => {
    const s = doc.session;
    if (!s || s.index == null || s.stale) return null;
    if (doc.busy) return 'saving';
    if (previewError) return 'error';
    if (docDirty()) return 'saving';            // se guardará en un momento
    return s.modified.includes(s.index) ? 'saved' : null;
  })();

  // Loads an equation read from an SVG or a PNG (result of parseSvgForLatex or
  // parsePngForLatex; null when the file had no metadata).
  const loadEquation = useCallback((result, name, okMessage = null) => {
    if (result) {
      const { formula, mode, fontSize: svgFontSize, fontFamily: svgFontFamily, fileName, name: eqName,
              color: svgColor, display: svgDisplay } = result;

      loadedFilenameRef.current = fileName || null;
      equationNameRef.current   = eqName || '';
      setEquationName(eqName || '');

      // Antes de la posible recarga por la fuente, para que viajen en mj-restore
      colorRef.current   = svgColor ?? DEFAULT_COLOR;
      displayRef.current = svgDisplay ?? true;
      setColor(colorRef.current);
      setDisplay(displayRef.current);

      // Apply defaults when metadata is absent
      const targetFontSize   = (svgFontSize   != null && svgFontSize > 0) ? svgFontSize   : 12;
      const targetFontFamily = svgFontFamily ?? '';

      const recovered = okMessage ?? t.formulaRecovered(formula.substring(0, 60) + (formula.length > 60 ? '…' : ''));

      // El mensaje de «recuperada» lo pone renderLatex al terminar: puesto aquí,
      // el «Renderizado» de después lo tapaba al momento.
      fontSizeRef.current = targetFontSize;
      setFontSize(targetFontSize);
      inputModeRef.current = mode;
      setInputMode(mode);
      latexInputRef.current = formula;
      setLatexInput(formula);
      // Con otra fuente, primero se cambia (sin recargar) y después se compone
      if (targetFontFamily !== fontRef.current) {
        switchFont(targetFontFamily).then(ok => { if (ok) renderLatex(formula, targetFontSize, recovered); });
      } else {
        renderLatex(formula, targetFontSize, recovered);
      }
    } else {
      setStatus(t.noFormulaMetadata(name), 'err');
    }
  }, [renderLatex, setStatus, t, switchFont]);

  const loadPickerItem = useCallback((item, okMessage) => loadEquation(item.parsed, item.name, okMessage), [loadEquation]);

  const handleLoadFile = useCallback(async (file) => {
    if (!file) return;
    if (!isSvgFile(file) && !isPngFile(file)) {
      setStatus(t.selectSvgFile, 'err');
      return;
    }
    let item;
    try {
      item = await readImageFile(file);
    } catch {
      setStatus(t.errorReadingFile, 'err');
      return;
    }
    try { loadPickerItem(item); } catch (err) { setStatus(t.errorParsingSvg(errorText(err, t)), 'err'); }
  }, [loadPickerItem, setStatus, t]);

  const handleLoadDoc = useCallback(async (file) => {
    setStatus(t.extractingSvgs, '');
    setSvgPicker([]);
    try {
      const svgs = await extractSvgsFromDoc(file);
      if (svgs.length === 0) {
        setStatus(t.noSvgsFound, 'err');
        return;
      }
      if (svgs.length === 1) {
        loadPickerItem(svgs[0]);
        return;
      }
      setSvgPicker(svgs);
      setStatus(t.svgsFound(svgs.length), '');
    } catch (e) {
      setStatus(t.errorProcessingDoc(errorText(e, t)), 'err');
    }
  }, [loadPickerItem, setStatus, t]);

  const handleLoadFiles = useCallback(async (files) => {
    if (!files || files.length === 0) return;

    // Single file: existing behavior
    if (files.length === 1) {
      const file = files[0];
      const ext  = file.name.split('.').pop().toLowerCase();
      if (DOC_EXTENSIONS.includes(ext)) handleLoadDoc(file);
      else handleLoadFile(file);
      return;
    }

    // Multiple files: gather equations from every SVG and every document
    setStatus(t.extractingSvgs, '');
    setSvgPicker([]);

    const isDoc = f => DOC_EXTENSIONS.includes(f.name.split('.').pop().toLowerCase());

    try {
      const groups = await Promise.all(files.map(f => {
        if (isSvgFile(f) || isPngFile(f)) return readImageFile(f).then(item => [item]);
        if (isDoc(f)) return extractSvgsFromDoc(f);
        return Promise.resolve([]);
      }));

      const all = groups.flat();
      all.sort((a, b) => (b.latex ? 1 : 0) - (a.latex ? 1 : 0));

      if (all.length === 0) {
        setStatus(t.noSvgsFound, 'err');
      } else if (all.length === 1) {
        loadPickerItem(all[0]);
      } else {
        setSvgPicker(all);
        setStatus(t.svgsFound(all.length), '');
      }
    } catch (e) {
      setStatus(t.errorProcessingDoc(errorText(e, t)), 'err');
    }
  }, [handleLoadDoc, handleLoadFile, loadPickerItem, setStatus, t]);

  return (
    <>
      <Header dark={dark} onToggleDark={toggleDark} layout={layout} onToggleLayout={toggleLayout} />
      <InstallPrompt />
      <main>
        {/* La imagen primero: a la izquierda en horizontal, arriba en vertical (así la
            fuente queda junto al visor del documento) */}
        <div className={`panels ${layout}`}>
          <Preview
            mjReady={mjReady}
            svgHtml={previewSvgHtml}
            error={previewError}
            onDownloadSvg={() => handleDownload('svg')}
            onDownloadPng={() => handleDownload('png')}
            color={color}
            onColorChange={handleColorChange}
            display={display}
            onDisplayChange={handleDisplayChange}
            onCopySvg={handleCopySvg}
            onCopyPng={handleCopyPng}
            onCopyMathml={handleCopyMathml}
            fontSize={fontSize}
            onFontSizeChange={handleFontSizeChange}
            font={font}
            onFontChange={handleFontChange}
          />
          <LatexInput
            value={latexInput}
            onChange={v => { latexInputRef.current = v; setLatexInput(v); loadedFilenameRef.current = null; }}
            onRender={renderLatex}
            inputMode={inputMode}
            onModeChange={handleModeChange}
            dark={dark}
            equationName={equationName}
            onEquationNameChange={handleEquationNameChange}
            focusRequest={focusRequest}
          />
        </div>

        <div
          id="status"
          className={status.type}
          role="status"
          aria-live="polite"
        >
          {status.message}
        </div>

        <DocEditBar doc={doc} onClose={closeDoc} onUndo={undoDoc} saveState={docSaveState}
                    canInsert={showViewer} placing={placing && showViewer}
                    onInsert={startInsert} onCancelInsert={() => { setPlacing(false); setStatus(''); }}
                    onDelete={deleteDoc} />

        {showViewer && (
          <DocViewer
            name={doc.session.name}
            kind={doc.session.kind}
            bytes={doc.session.bytes}
            drawn={doc.session.drawn}
            items={docItems}
            onSelect={selectDocItem}
            placing={placing}
            onPlace={placeDoc}
            onCancelPlace={() => { setPlacing(false); setStatus(''); }}
            onFailed={() => { setViewerFailed(doc.session.drawn); setStatus(t.docViewerError, 'err'); }}
          />
        )}

        {doc.session && !showViewer && (
          <SvgPicker items={docItems} onSelect={selectDocItem} />
        )}

        {svgPicker.length > 0 && (
          <SvgPicker
            items={svgPicker}
            onSelect={(item) => { loadPickerItem(item); setSvgPicker([]); }}
            onClose={() => setSvgPicker([])}
          />
        )}

        <DropZone onFiles={handleLoadFiles} />

        <ConvertDoc mjReady={mjReady} font={font} onStatus={setStatus}
                    onEditDoc={doc.open} editBusy={doc.busy} />
      </main>
      <Footer />
    </>
  );
}
