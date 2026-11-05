import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import {
  getKeyGemini, setKeyGemini, getModeloGemini, setModeloGemini, getListaModelos,
  buscarModelosDisponibles, restaurarListaModelos, reconocerManuscrito,
  trazosAPngBase64, dibujarTrazo,
} from '../utils/handwriting';

const ALTO_CANVAS = 240;
const GROSOR = 3;
const RADIO_BORRADOR = 12;

// Panel modal para escribir la ecuación con lápiz, dedo o ratón y convertirla en
// código (LaTeX o AsciiMath, según el modo del editor) con Gemini.
export function HandwritingPanel({ inputMode, onAccept, onClose }) {
  const { t } = useLanguage();

  const canvasRef = useRef(null);
  const trazos = useRef([]);         // trazos terminados: listas de puntos {x, y}
  const trazoActual = useRef(null);  // lista de puntos, 'borrando' o null
  const hayLapiz = useRef(false);    // visto un lápiz: se ignoran los dedos (la palma)
  const abortController = useRef(null);

  const [herramienta, setHerramienta] = useState('lapiz');
  const [nTrazos, setNTrazos] = useState(0);
  const [codigo, setCodigo] = useState('');
  const [estado, setEstado] = useState({ tipo: 'inicio' }); // inicio, reconociendo, reconocido, error
  const [progreso, setProgreso] = useState(0);
  const [modeloProbando, setModeloProbando] = useState('');
  const [vistaPrevia, setVistaPrevia] = useState('');

  // Configuración de Gemini
  const [key, setKey] = useState(getKeyGemini());
  const [keyNueva, setKeyNueva] = useState('');
  const [modelo, setModelo] = useState(getModeloGemini());
  const [modelos, setModelos] = useState(getListaModelos());
  const [verConfig, setVerConfig] = useState(!getKeyGemini());
  const [buscando, setBuscando] = useState(false);
  const [avisoConfig, setAvisoConfig] = useState({ texto: '', tipo: '' });

  const modoNombre = inputMode === 'asciimath' ? 'AsciiMath' : 'LaTeX';
  const reconociendo = estado.tipo === 'reconociendo';

  const cerrar = () => {
    abortController.current?.abort();
    onClose();
  };

  // Escape cierra el panel (Ctrl/⌘+Enter en el resultado lo acepta)
  useEffect(() => {
    const alPulsar = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); cerrar(); }
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  });

  // Ajustar el canvas a su ancho real (y a la densidad de píxeles) y redibujar
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ajustar = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = ALTO_CANVAS * dpr;
      redibujar();
    };
    ajustar();
    const observador = new ResizeObserver(ajustar);
    observador.observe(canvas);
    // En iPadOS cancelar los Pointer Events no basta: si el contacto dura un poco,
    // Safari selecciona el texto cercano y abre su menú (Copiar, Seleccionar…)
    const cancelarGesto = (e) => e.preventDefault();
    canvas.addEventListener('touchstart', cancelarGesto, { passive: false });
    canvas.addEventListener('touchmove', cancelarGesto, { passive: false });
    return () => {
      observador.disconnect();
      canvas.removeEventListener('touchstart', cancelarGesto);
      canvas.removeEventListener('touchmove', cancelarGesto);
    };
  }, []);

  // El color de la tinta sigue al tema: al cambiarlo, se redibuja
  useEffect(() => {
    const observador = new MutationObserver(redibujar);
    observador.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observador.disconnect();
  }, []);

  // Barra de progreso orientativa mientras se espera a Gemini
  useEffect(() => {
    if (!reconociendo) return;
    setProgreso(5);
    const intervalo = setInterval(() => {
      setProgreso(p => p < 60 ? p + 8 : p < 85 ? p + 2 : p < 90 ? p + 0.5 : p);
    }, 400);
    return () => clearInterval(intervalo);
  }, [reconociendo]);

  // Vista previa del código reconocido (o corregido a mano)
  useEffect(() => {
    const texto = codigo.trim();
    if (!texto) { setVistaPrevia(''); return; }
    let vigente = true;
    const temporizador = setTimeout(async () => {
      const mj = window.MathJax;
      const render = inputMode === 'asciimath' ? mj?.asciimath2svgPromise : mj?.tex2svgPromise;
      if (!render) return;
      try {
        const contenedor = await render.call(mj, texto, { display: true });
        if (!vigente) return;
        const svg = contenedor.querySelector('svg');
        const conError = contenedor.querySelector('[data-mml-node="merror"]');
        setVistaPrevia(svg && !conError ? svg.outerHTML : '');
      } catch {
        if (vigente) setVistaPrevia('');
      }
    }, 250);
    return () => { vigente = false; clearTimeout(temporizador); };
  }, [codigo, inputMode]);

  function redibujar() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const tinta = getComputedStyle(canvas).color || '#1a1a1a';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = tinta;
    ctx.fillStyle = tinta;
    ctx.lineWidth = GROSOR;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    trazos.current.forEach(tr => dibujarTrazo(ctx, tr, GROSOR));
    if (Array.isArray(trazoActual.current)) dibujarTrazo(ctx, trazoActual.current, GROSOR);
  }

  const getPos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  // El borrador quita los trazos enteros que toca
  const borrarEn = ({ x, y }) => {
    const antes = trazos.current.length;
    trazos.current = trazos.current.filter(tr =>
      !tr.some(p => Math.hypot(p.x - x, p.y - y) < RADIO_BORRADOR));
    if (trazos.current.length !== antes) {
      setNTrazos(trazos.current.length);
      redibujar();
    }
  };

  const alBajar = (e) => {
    if (e.pointerType === 'pen') hayLapiz.current = true;
    if (e.pointerType === 'touch' && hayLapiz.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    canvasRef.current.setPointerCapture(e.pointerId);
    const pos = getPos(e);
    // El botón trasero del lápiz (o su goma) borra aunque esté elegido el lápiz
    const goma = herramienta === 'borrador' || (e.pointerType === 'pen' && (e.buttons & 32));
    if (goma) {
      trazoActual.current = 'borrando';
      borrarEn(pos);
    } else {
      trazoActual.current = [pos];
      redibujar();
    }
  };

  const alMover = (e) => {
    if (!trazoActual.current) return;
    if (e.pointerType === 'touch' && hayLapiz.current) return;
    // Los lápices dan más puntos de los que llegan en cada evento
    // (la lista puede venir vacía, p. ej. en eventos sintéticos: entonces vale el propio)
    const agrupados = e.nativeEvent.getCoalescedEvents?.();
    const eventos = agrupados?.length ? agrupados : [e.nativeEvent];
    if (trazoActual.current === 'borrando') {
      eventos.forEach(ev => borrarEn(getPos(ev)));
    } else {
      eventos.forEach(ev => trazoActual.current.push(getPos(ev)));
      redibujar();
    }
  };

  const alSubir = () => {
    if (Array.isArray(trazoActual.current)) {
      trazos.current = [...trazos.current, trazoActual.current];
      setNTrazos(trazos.current.length);
    }
    trazoActual.current = null;
  };

  const deshacer = () => {
    trazos.current = trazos.current.slice(0, -1);
    setNTrazos(trazos.current.length);
    redibujar();
  };

  const borrarTodo = () => {
    trazos.current = [];
    setNTrazos(0);
    redibujar();
  };

  const reconocer = async () => {
    abortController.current = new AbortController();
    setEstado({ tipo: 'reconociendo' });
    const t0 = performance.now();
    try {
      const imagen = trazosAPngBase64(trazos.current, GROSOR);
      const resultado = await reconocerManuscrito(imagen, inputMode, abortController.current.signal, setModeloProbando);
      setCodigo(resultado.codigo);
      setEstado({
        tipo: 'reconocido',
        segundos: ((performance.now() - t0) / 1000).toFixed(1),
        modelo: resultado.modelo,
        fallidos: resultado.fallidos,
      });
    } catch (err) {
      if (err.name === 'AbortError') {
        setEstado({ tipo: 'inicio' });
      } else if (err.message === 'key_incorrecta' || err.message === 'sin_key') {
        setEstado({ tipo: 'error', mensaje: t.hwErrorKey });
        setVerConfig(true);
      } else if (err.message === 'modelos_saturados') {
        setEstado({ tipo: 'error', mensaje: t.hwErrorBusy(err.fallidos.join(', '), err.detalle) });
      } else if (err.message === 'respuesta_vacia') {
        setEstado({ tipo: 'error', mensaje: t.hwErrorEmpty });
      } else {
        setEstado({ tipo: 'error', mensaje: t.hwError(err.message) });
      }
    } finally {
      abortController.current = null;
    }
  };

  const aceptar = () => {
    if (!codigo.trim() || reconociendo) return;
    onAccept(codigo.trim());
    onClose();
  };

  // ── Configuración de Gemini ──────────────────────────────
  const guardarKey = () => {
    setKeyGemini(keyNueva);
    setKey(getKeyGemini());
    setKeyNueva('');
    setAvisoConfig({ texto: '', tipo: '' });
    if (getKeyGemini()) setVerConfig(false);
  };

  const borrarKey = () => {
    setKeyGemini('');
    setKey('');
  };

  const elegirModelo = (valor) => setModelo(setModeloGemini(valor));

  const buscarModelos = async () => {
    setBuscando(true);
    setAvisoConfig({ texto: '', tipo: '' });
    try {
      const lista = await buscarModelosDisponibles();
      setModelos(lista);
      setAvisoConfig({ texto: t.hwModelsFound(lista.length), tipo: 'ok' });
    } catch (err) {
      const textos = { key_incorrecta: t.hwErrorKey, sin_key: t.hwNoKey, sin_modelos: t.hwNoModels };
      setAvisoConfig({ texto: textos[err.message] || t.hwError(err.message), tipo: 'err' });
    } finally {
      setBuscando(false);
    }
  };

  const restaurarModelos = () => {
    setModelos(restaurarListaModelos());
    setAvisoConfig({ texto: '', tipo: '' });
  };

  const config = (
    <div className="hw-config">
      <div className="hw-config-row">
        <span className="hw-config-label">{t.hwKeyLabel}</span>
        {key ? (
          <>
            <span className="hw-key-saved">{t.hwKeySaved(key.slice(-4))}</span>
            <button className="act-btn" onClick={borrarKey}>{t.hwKeyDelete}</button>
          </>
        ) : (
          <>
            <input
              type="password"
              className="hw-input"
              value={keyNueva}
              placeholder="AIza…"
              autoComplete="off"
              spellCheck={false}
              onChange={e => setKeyNueva(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && keyNueva.trim()) guardarKey(); }}
            />
            <button className="act-btn primary" disabled={!keyNueva.trim()} onClick={guardarKey}>{t.hwKeySave}</button>
          </>
        )}
      </div>
      <div className="hw-config-row">
        <span className="hw-config-label">{t.hwModelLabel}</span>
        <input
          className="hw-input"
          list="hw-modelos"
          value={modelo}
          spellCheck={false}
          onChange={e => setModelo(e.target.value)}
          onBlur={e => elegirModelo(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') elegirModelo(e.target.value); }}
        />
        <datalist id="hw-modelos">
          {modelos.map(m => <option key={m} value={m} />)}
        </datalist>
        <button className="act-btn" disabled={!key || buscando} onClick={buscarModelos}>
          {buscando ? t.hwSearching : t.hwSearchModels}
        </button>
        <button className="act-btn" onClick={restaurarModelos}>{t.hwRestoreModels}</button>
      </div>
      {avisoConfig.texto && <div className={`hw-msg ${avisoConfig.tipo}`}>{avisoConfig.texto}</div>}
      <div className="hw-help">
        {t.hwKeyHelp}{' '}
        <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">aistudio.google.com</a>
      </div>
    </div>
  );

  return (
    <div className="hw-overlay" onPointerDown={e => { if (e.target === e.currentTarget) cerrar(); }}>
      <div className="hw-panel" role="dialog" aria-modal="true" aria-label={t.hwTitle}>
        <div className="hw-header">
          <span className="hw-title">
            <i className="ti ti-writing" aria-hidden="true" /> {t.hwTitle} · {modoNombre}
          </span>
          <button
            className={`hw-icon-btn${verConfig ? ' active' : ''}`}
            title={t.hwSettings}
            aria-label={t.hwSettings}
            onClick={() => setVerConfig(v => !v)}
          >
            <i className="ti ti-settings" aria-hidden="true" />
          </button>
          <button className="hw-icon-btn" title={t.close} aria-label={t.close} onClick={cerrar}>
            <i className="ti ti-x" aria-hidden="true" />
          </button>
        </div>

        {!key && <div className="hw-msg warn">{t.hwNoKey}</div>}
        {verConfig && config}

        <canvas
          ref={canvasRef}
          className="hw-canvas"
          style={{ height: ALTO_CANVAS, cursor: herramienta === 'borrador' ? 'cell' : 'crosshair' }}
          onPointerDown={alBajar}
          onPointerMove={alMover}
          onPointerUp={alSubir}
          onPointerCancel={alSubir}
        />

        <div className="hw-bar">
          <div className="mode-toggle">
            <button className={`mode-btn${herramienta === 'lapiz' ? ' active' : ''}`} onClick={() => setHerramienta('lapiz')}>
              <i className="ti ti-pencil" aria-hidden="true" /> {t.hwPen}
            </button>
            <button className={`mode-btn${herramienta === 'borrador' ? ' active' : ''}`} onClick={() => setHerramienta('borrador')}>
              <i className="ti ti-eraser" aria-hidden="true" /> {t.hwEraser}
            </button>
          </div>
          <button className="act-btn" disabled={nTrazos === 0} onClick={deshacer}>
            <i className="ti ti-arrow-back-up" aria-hidden="true" /> {t.hwUndo}
          </button>
          <button className="act-btn" disabled={nTrazos === 0} onClick={borrarTodo}>
            <i className="ti ti-trash" aria-hidden="true" /> {t.hwClear}
          </button>
          <span className="actions-spacer" />
          {reconociendo
            ? <button className="act-btn" onClick={() => abortController.current?.abort()}>{t.hwCancel}</button>
            : <button className="act-btn primary" disabled={!key || nTrazos === 0} onClick={reconocer}>
                <i className="ti ti-sparkles" aria-hidden="true" /> {t.hwRecognize}
              </button>}
        </div>

        {reconociendo && (
          <>
            <div className="hw-progress"><div style={{ width: `${progreso}%` }} /></div>
            <div className="hw-note">{t.hwTrying(modeloProbando)}</div>
          </>
        )}
        {/* Otro modelo ha sustituido al elegido: se sugiere quedarse con él */}
        {estado.tipo === 'reconocido' && estado.fallidos.length > 0 && estado.modelo !== modelo && (
          <div className="hw-msg info">
            {t.hwOtherModel(estado.fallidos.join(', '), estado.modelo)}{' '}
            <button className="act-btn" onClick={() => elegirModelo(estado.modelo)}>{t.hwUseModel}</button>
          </div>
        )}
        {estado.tipo === 'error' && <div className="hw-msg err">{estado.mensaje}</div>}

        <div className="hw-result-label">
          {t.hwResult(modoNombre)}
          {estado.tipo === 'reconocido' && <span className="hw-note"> ({estado.segundos} s · {estado.modelo})</span>}
        </div>
        <textarea
          className="hw-code"
          rows={2}
          value={codigo}
          disabled={reconociendo}
          spellCheck={false}
          onChange={e => setCodigo(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); aceptar(); }
          }}
        />
        {vistaPrevia && <div className="hw-preview" dangerouslySetInnerHTML={{ __html: vistaPrevia }} />}

        <div className="hw-bar hw-footer">
          <span className="hw-note">{t.hwReplaceNote}</span>
          <span className="actions-spacer" />
          <button className="act-btn" onClick={cerrar}>{t.hwCancel}</button>
          <button className="act-btn primary" disabled={!codigo.trim() || reconociendo} onClick={aceptar}>
            <i className="ti ti-check" aria-hidden="true" /> {t.hwAccept}
          </button>
        </div>
      </div>
    </div>
  );
}
