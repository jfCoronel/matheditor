import { useState, useRef, useCallback, useEffect } from 'react';
import { pickDocument, HAS_FILE_PICKERS } from '../utils/docFile';
// docEdit (and JSZip) loads when the first document opens, not with the app
let docEditModule = null;
const docEdit = async () => (docEditModule ??= await import('../utils/docEdit'));
const listDocEquations  = async (...a) => (await docEdit()).listDocEquations(...a);
const updateDocEquation = async (...a) => (await docEdit()).updateDocEquation(...a);
const insertDocEquation = async (...a) => (await docEdit()).insertDocEquation(...a);
const deleteDocEquation = async (...a) => (await docEdit()).deleteDocEquation(...a);
import { idbGet, idbSet, idbDel } from '../utils/idb';
import { errorText } from '../utils/appError';

const KEY = 'doc-session';
const MAX_UNDO = 20;   // pasos de deshacer que se guardan (cada uno es una copia del documento)

// Únicos también entre recargas de la página (el historial guardado los conserva)
let visits = 0;
const newVisit = () => Date.now() * 1000 + (++visits % 1000);

// Las posiciones de las ecuaciones modificadas, tras insertar una en at (+1) o borrarla (-1)
const shift = (list, at, by) => list
  .filter(i => !(by < 0 && i === at))
  .map(i => (i >= at && (by > 0 || i > at) ? i + by : i));

const sameBytes = (a, b) => a?.length === b?.length && a.every((x, i) => x === b[i]);

// ¿Ha cambiado de verdad el archivo? La fecha sola no basta: iCloud, Spotlight o el
// propio Word pueden cambiarla después de guardar sin tocar el contenido, y tomarlo
// por un cambio externo recargaba el documento y vaciaba el historial de deshacer.
// -> { file, bytes } si cambió el contenido; null si sigue igual (con la fecha al día).
async function changedOnDisk(s, file) {
  if (file.lastModified === s.lastModified) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (sameBytes(bytes, s.bytes)) { s.lastModified = file.lastModified; return null; }
  return { file, bytes };
}

/**
 * Editar ecuaciones dentro de un .docx, .odt, .pptx u .odp y guardarlas sobre el original.
 *
 * Se trabaja con el acceso al archivo (File System Access API, solo Chrome y
 * Edge), no con una copia: así se puede escribir en el mismo sitio y saber si
 * alguien lo ha cambiado por fuera desde que se leyó (lastModified).
 *
 * La ecuación se guarda sola mientras se edita (App llama a apply tras cada pausa)
 * y al pasar a otra. No se acumulan cambios sin guardar a propósito: el documento
 * se recarga solo cuando cambia fuera (en Word), y con cambios pendientes habría
 * que elegir entre perder los de la app o los de Word.
 *
 * El historial para deshacer agrupa por «visita»: todos los guardados mientras se
 * edita una misma ecuación son un solo paso, el que devuelve el documento a como
 * estaba antes de empezar con ella. Empieza de nuevo al abrir o recargar.
 *
 * La sesión se guarda en IndexedDB (acceso al archivo, ecuación elegida,
 * historial), porque cambiar de fuente recarga la página. Después de recargar,
 * el navegador exige un clic para volver a dar permiso: por eso se ofrece
 * «Reanudar» en lugar de seguir sin más.
 *
 *   buildEquation(): Promise<{ svg, png, widthPt, heightPt, depthPt, source, name } | null>
 *
 * session = { handle, name, kind, bytes, lastModified, equations, index, drawn,
 *             visit, history: [{ bytes, modified, visit, index, moved? }], modified: [índices], stale?, missing? }
 *
 * Crear o borrar una ecuación mueve de sitio las que van detrás: las posiciones de
 * modified se corrigen, el visor se vuelve a pintar (drawn nuevo) y el paso del
 * historial lo apunta (moved) para hacer lo mismo al deshacerlo.
 *
 * drawn cambia solo cuando el documento se lee de nuevo (abrir, recargar, cambio en
 * Word): el visor lo redibuja entonces. Los guardados de la app no lo cambian, porque
 * no mueven las ecuaciones de sitio, y el visor solo cambia la imagen de la editada.
 */
export function useDocSession({ t, setStatus, buildEquation }) {
  const [session, setSession]   = useState(null);
  const [resume,  setResume]    = useState(null);  // sesión guardada antes de recargar, pendiente de permiso
  const [busy,    setBusyState] = useState(false);
  const sessionRef = useRef(null);
  const busyRef    = useRef(false);   // la comprobación periódica no debe pisar una escritura
  const pending    = useRef(Promise.resolve());
  sessionRef.current = session;

  const setBusy = useCallback(b => { busyRef.current = b; setBusyState(b); }, []);

  const persist = useCallback(s => {
    pending.current = s
      ? idbSet(KEY, { handle: s.handle, name: s.name, kind: s.kind, index: s.index,
                      bytes: s.bytes, history: s.history, modified: s.modified })
      : idbDel(KEY);
    return pending.current;
  }, []);

  // Para esperar a que la sesión esté guardada antes de recargar la página
  const flush = useCallback(() => pending.current, []);

  useEffect(() => {
    idbGet(KEY).then(saved => { if (saved?.handle) setResume(saved); });
  }, []);

  // El ref se pone ya, sin esperar al render: la comprobación periódica lo lee
  const update = useCallback(s => { sessionRef.current = s; setSession(s); persist(s); }, [persist]);

  // Lee el archivo y su lista de ecuaciones
  async function load(handle) {
    const file  = await handle.getFile();
    const { docKind } = await docEdit();
    const kind  = docKind(file.name);
    const bytes = new Uint8Array(await file.arrayBuffer());
    return { file, kind, bytes, equations: kind ? await listDocEquations(bytes, kind) : [] };
  }

  const fresh = (handle, file, kind, bytes, equations, index = null) => ({
    handle, name: file.name, kind, bytes, lastModified: file.lastModified,
    equations, index, drawn: newVisit(), visit: newVisit(), history: [], modified: [],
  });

  const open = useCallback(async () => {
    if (!HAS_FILE_PICKERS) { setStatus(t.docEditUnsupported, 'err'); return; }
    const picked = await pickDocument({ presentations: true });
    if (picked.status !== 'ok') return;
    try {
      setBusy(true);
      const { file, kind, bytes, equations } = await load(picked.handle);
      if (!kind) { setStatus(t.docEditUnsupportedKind(file.name.split('.').pop()), 'err'); return; }
      // Sin ecuaciones también se abre: se puede crear la primera
      setResume(null);
      const s = fresh(picked.handle, file, kind, bytes, equations);
      update(s);
      setStatus(equations.length ? t.docEditChoose(file.name, equations.length) : t.docEditEmpty(file.name), '');
    } catch (e) {
      setStatus(t.errorProcessingDoc(errorText(e, t)), 'err');
    } finally {
      setBusy(false);
    }
  }, [setBusy, setStatus, t, update]);

  const select = useCallback(item => {
    const s = sessionRef.current;
    if (s) update({ ...s, index: item.index, visit: newVisit() });
  }, [update]);

  // Permiso de escritura (lo pide el navegador la primera vez, dentro del clic)
  async function writable(handle) {
    const opts = { mode: 'readwrite' };
    if ((await handle.queryPermission?.(opts)) === 'granted') return true;
    return (await handle.requestPermission?.(opts)) === 'granted';
  }

  async function writeFile(s, bytes) {
    const w = await s.handle.createWritable();
    await w.write(bytes);
    await w.close();
    return (await s.handle.getFile()).lastModified;
  }

  // Comprueba que nadie ha tocado el archivo desde que se leyó. Si lo han hecho,
  // no se escribe: se perderían esos cambios.
  async function unchanged(s) {
    if (!(await changedOnDisk(s, await s.handle.getFile()))) return true;
    update({ ...s, stale: true });
    setStatus(t.docChangedOutside(s.name), 'err');
    return false;
  }

  // Escribe unos bytes nuevos en el documento: comprueba antes permiso y cambios externos
  async function save(s, bytes, changes) {
    if (!(await writable(s.handle))) { setStatus(t.docEditNoPermission, 'err'); return false; }
    if (!(await unchanged(s))) return false;
    const lastModified = await writeFile(s, bytes);
    const equations = await listDocEquations(bytes, s.kind);
    const next = { ...s, bytes, lastModified, equations, stale: false, ...changes };
    if (!equations.some(e => e.index === next.index)) next.index = null;
    update(next);
    return next;
  }

  // -> true si se guardó. quiet: sin mensaje (el guardado automático mientras se escribe)
  const apply = useCallback(async ({ quiet = false } = {}) => {
    const s = sessionRef.current;
    if (!s || s.index == null) return false;
    setBusy(true);
    try {
      const eq = await buildEquation();
      if (!eq) { setStatus(t.nothingToDownload, 'err'); return false; }
      const bytes = await updateDocEquation(s.bytes, s.kind, s.index, eq);
      // Otro guardado de la misma visita no añade paso: el que hay ya vuelve a antes de ella
      const sameVisit = s.history[s.history.length - 1]?.visit === s.visit;
      const saved = await save(s, bytes, {
        history: sameVisit ? s.history
          : [...s.history, { bytes: s.bytes, modified: s.modified, visit: s.visit, index: s.index }].slice(-MAX_UNDO),
        modified: s.modified.includes(s.index) ? s.modified : [...s.modified, s.index],
      });
      if (saved && !quiet) setStatus(t.docEditUpdated(s.name), 'ok');
      return !!saved;
    } catch (e) {
      setStatus(e.message === 'equation-gone' ? t.docEquationGone : t.docEditFailed(errorText(e, t)), 'err');
      return false;
    } finally {
      setBusy(false);
    }
  }, [buildEquation, setBusy, setStatus, t, update]); // eslint-disable-line react-hooks/exhaustive-deps

  // Un paso que cambia cuántas ecuaciones hay (crear o borrar): siempre es un paso
  // propio de «Deshacer», y el visor se vuelve a pintar
  const structural = (s, changes) => ({
    history: [...s.history, { bytes: s.bytes, modified: s.modified, visit: s.visit, index: s.index, moved: true }].slice(-MAX_UNDO),
    drawn: newVisit(),
    visit: newVisit(),
    ...changes,
  });

  // Crea una ecuación con la del editor en place ({ paragraph, after }) y la deja
  // elegida. -> la sesión nueva, o null
  const insert = useCallback(async place => {
    const s = sessionRef.current;
    if (!s) return null;
    setBusy(true);
    try {
      const eq = await buildEquation();
      if (!eq) { setStatus(t.docInsertNothing, 'err'); return null; }
      const { bytes, index } = await insertDocEquation(s.bytes, s.kind, place, eq);
      const modified = shift(s.modified, index, +1);
      const saved = await save(s, bytes, structural(s, { index, modified: [...modified, index] }));
      if (saved) setStatus(t.docInserted(s.name), 'ok');
      return saved || null;
    } catch (e) {
      setStatus(e.message === 'place-gone' ? t.docPlaceGone : t.docEditFailed(errorText(e, t)), 'err');
      return null;
    } finally {
      setBusy(false);
    }
  }, [buildEquation, setBusy, setStatus, t, update]); // eslint-disable-line react-hooks/exhaustive-deps

  // Borra la ecuación elegida. -> true si se borró
  const remove = useCallback(async () => {
    const s = sessionRef.current;
    if (!s || s.index == null) return false;
    setBusy(true);
    try {
      const bytes = await deleteDocEquation(s.bytes, s.kind, s.index);
      const saved = await save(s, bytes, structural(s, { index: null, modified: shift(s.modified, s.index, -1) }));
      if (saved) setStatus(t.docDeleted(s.name), 'ok');
      return !!saved;
    } catch (e) {
      setStatus(e.message === 'equation-gone' ? t.docEquationGone : t.docEditFailed(errorText(e, t)), 'err');
      return false;
    } finally {
      setBusy(false);
    }
  }, [setBusy, setStatus, t, update]); // eslint-disable-line react-hooks/exhaustive-deps

  // Deshace el último paso: vuelve a escribir el documento de antes.
  // -> la sesión nueva (App recarga en el editor la ecuación recuperada), o null
  const undo = useCallback(async () => {
    const s = sessionRef.current;
    const last = s?.history[s.history.length - 1];
    if (!last) return null;
    setBusy(true);
    try {
      // Visita nueva: lo que se edite después es otro paso, no parte del deshecho
      const saved = await save(s, last.bytes, {
        history: s.history.slice(0, -1), modified: last.modified, visit: newVisit(),
        ...(last.index !== undefined && { index: last.index }),
        ...(last.moved && { drawn: newVisit() }),
      });
      if (saved) setStatus(t.docUndoneStep(s.name, saved.history.length), 'ok');
      return saved || null;
    } catch (e) {
      setStatus(t.docEditFailed(errorText(e, t)), 'err');
      return null;
    } finally {
      setBusy(false);
    }
  }, [setBusy, setStatus, t, update]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lo que se ha leído pasa a ser el punto de partida, también para deshacer: si
  // no, «Deshacer» borraría lo que se haya hecho fuera (en Word) desde entonces.
  function reloaded(s, file, bytes, equations) {
    // Ya cargado: equations sale de listDocEquations
    const index = docEditModule.findSameEquation(s.equations.find(e => e.index === s.index), equations);
    const next = { ...fresh(s.handle, file, s.kind, bytes, equations, index) };
    update(next);
    return index;
  }

  // Vuelve a leer el archivo (por ejemplo, después de cambiarlo en Word)
  const reload = useCallback(async () => {
    const s = sessionRef.current;
    if (!s) return;
    setBusy(true);
    try {
      const { file, bytes, equations } = await load(s.handle);
      const index = reloaded(s, file, bytes, equations);
      setStatus(index == null ? t.docEditReloaded(s.name, equations.length) : t.docReloadedKept(s.name), '');
    } catch (e) {
      setStatus(t.errorProcessingDoc(errorText(e, t)), 'err');
    } finally {
      setBusy(false);
    }
  }, [setBusy, setStatus, t, update]); // eslint-disable-line react-hooks/exhaustive-deps

  // Al volver a la pestaña y cada pocos segundos mientras se ve, mirar si el
  // archivo ha cambiado fuera y, si es así, recargarlo solo.
  const checkExternal = useCallback(async () => {
    const s = sessionRef.current;
    if (!s || busyRef.current || document.visibilityState !== 'visible') return;
    let file;
    try {
      file = await s.handle.getFile();
    } catch {
      if (!s.missing) { update({ ...s, missing: true }); setStatus(t.docMissing(s.name), 'err'); }
      return;
    }
    if (file.lastModified === s.lastModified || busyRef.current) return;

    setBusy(true);
    try {
      const changed = await changedOnDisk(s, file);
      if (!changed) return;
      const { bytes } = changed;
      const equations = await listDocEquations(bytes, s.kind);
      if (sessionRef.current !== s) return;           // cerrada o cambiada mientras tanto
      const index = reloaded(s, file, bytes, equations);
      setStatus(index == null ? t.docChangedReloaded(s.name, equations.length) : t.docChangedKept(s.name), '');
    } catch {
      // Lo normal es que Word lo esté guardando en este momento: otra vez en la próxima
    } finally {
      setBusy(false);
    }
  }, [setBusy, setStatus, t, update]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!session) return;
    const onVisible = () => { if (document.visibilityState === 'visible') checkExternal(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', checkExternal);
    const timer = setInterval(checkExternal, 4000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', checkExternal);
      clearInterval(timer);
    };
  }, [!!session, checkExternal]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = useCallback(() => {
    sessionRef.current = null;
    setSession(null);
    setResume(null);
    persist(null);
  }, [persist]);

  // Tras recargar: el clic de «Reanudar» da el permiso que el navegador exige.
  // El historial solo sigue valiendo si el archivo no ha cambiado entretanto.
  const doResume = useCallback(async () => {
    const saved = resume;
    if (!saved) return;
    setBusy(true);
    try {
      if (!(await writable(saved.handle))) { setStatus(t.docEditNoPermission, 'err'); return; }
      const { file, kind, bytes, equations } = await load(saved.handle);
      const same  = sameBytes(bytes, saved.bytes);
      const index = same && equations.some(e => e.index === saved.index) ? saved.index : null;
      setResume(null);
      const s = {
        ...fresh(saved.handle, file, kind, bytes, equations, index),
        ...(same && { history: saved.history ?? [], modified: saved.modified ?? [] }),
      };
      update(s);
      setStatus(t.docEditResumed(file.name), 'ok');
    } catch (e) {
      setResume(null);
      persist(null);
      setStatus(t.errorProcessingDoc(errorText(e, t)), 'err');
    } finally {
      setBusy(false);
    }
  }, [persist, resume, setBusy, setStatus, t, update]); // eslint-disable-line react-hooks/exhaustive-deps

  // Para quien lee fuera de un render (el guardado automático): estado al momento
  const current = useCallback(() => sessionRef.current, []);
  const isBusy  = useCallback(() => busyRef.current, []);

  return { session, resume, busy, open, select, apply, insert, remove, undo, reload, close, doResume, flush, current, isBusy };
}
