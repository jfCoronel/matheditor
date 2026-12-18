import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import { Icon } from './Icon';
import { EquationNavigator } from './EquationNavigator';

// Cada visor se descarga al abrirlo por primera vez (el de .docx lleva docx-preview)
const RENDERERS = {
  docx: () => import('../utils/docViewer').then(m => ({ render: m.renderDocxForViewer })),
  odt:  () => import('../utils/odtViewer').then(m => ({ render: m.renderOdtForViewer, mounted: m.paginateByHeight })),
  pptx: () => import('../utils/presViewer').then(m => ({ render: m.renderPptxForViewer, mounted: m.fitSlides })),
  odp:  () => import('../utils/presViewer').then(m => ({ render: m.renderOdpForViewer, mounted: m.fitSlides })),
};
const SLIDES = new Set(['pptx', 'odp']);
const PAGES = '.docx-wrapper > section.docx, .odt-page, .pres-slide';
const imageIndex = img => {
  const m = /\bmdx-eq-(\d+)\b/.exec(img?.className ?? '');
  return m ? Number(m[1]) : null;
};

// El número bajo cada página, para orientarse como en Word o Writer
function labelPages(host, word) {
  host.querySelectorAll(PAGES).forEach((page, i) => {
    const label = document.createElement('div');
    label.className = 'doc-page-label';
    label.textContent = `${word} ${i + 1}`;
    page.after(label);
  });
}

// La página (en el visor) de cada imagen de ecuación
function pagesOfImages(host) {
  const pageOf = new Map();
  host.querySelectorAll(PAGES).forEach((page, i) => {
    for (const img of page.querySelectorAll('img.mdx-eq')) pageOf.set(imageIndex(img), i + 1);
  });
  return pageOf;
}

// El navegador sale siempre que haya ecuaciones (se puede ocultar). Antes salía
// solo en documentos largos, y crear o borrar una ecuación lo hacía aparecer y
// desaparecer al cruzar el límite.
const NAV_KEY = 'doc-nav-hidden';

// La imagen que corresponde a una ecuación de la lista: su SVG, o su PNG si es un
// PNG pegado. key identifica la versión, para no tocar las que no han cambiado.
function itemImage(item) {
  if (item.previewUrl) return { key: item.previewUrl, src: item.previewUrl };
  if (!item.content) return null;
  const svg = item.content.replace(/currentColor/g, 'black');
  const tag = /<svg\b[^>]*>/.exec(svg)?.[0] ?? '';
  const pt = attr => { const m = new RegExp(`\\s${attr}="([\\d.]+)pt"`).exec(tag); return m ? Number(m[1]) : null; };
  const widthPt = pt('width'), heightPt = pt('height');
  return {
    key: item.content,
    src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
    widthPt: widthPt != null && heightPt != null ? widthPt : null,
    heightPt,
  };
}

// Cambia la imagen pintada por la de la ecuación guardada, con su tamaño nuevo
function patchImage(img, image) {
  img.src = image.src;
  if (image.widthPt == null) return;
  for (const el of [img, img.parentElement]) {
    // docx-preview envuelve la imagen en un bloque con su mismo tamaño
    if (el !== img && !(el.children.length === 1 && el.style.width)) continue;
    el.style.width  = `${image.widthPt}pt`;
    el.style.height = `${image.heightPt}pt`;
  }
}

// En una presentación, el punto de la diapositiva bajo el puntero:
// -> { slide, x, y } (x e y en fracciones de la diapositiva) y dónde pintar la marca
function pointAt(host, target, cx, cy) {
  const slide = target.closest?.('.pres-slide');
  if (!slide || !host.contains(slide)) return null;
  const r = slide.getBoundingClientRect();
  return {
    slide: Number(slide.dataset.slide),
    x: Math.min(1, Math.max(0, (cx - r.left) / r.width)),
    y: Math.min(1, Math.max(0, (cy - r.top) / r.height)),
  };
}

// Dónde iría una ecuación nueva según el puntero: el párrafo bajo él (o el más
// cercano en vertical, si está en un margen) y si antes o después, por la mitad en
// que esté. -> { paragraph, after, rect } o null
function placeAt(host, target, y) {
  let p = target.closest?.('.mdx-p');
  if (!p || !host.contains(p)) {
    let best = Infinity;
    p = null;
    for (const el of host.querySelectorAll('.mdx-p')) {
      const r = el.getBoundingClientRect();
      const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      if (d < best) { best = d; p = el; }
      if (!d) break;
    }
  }
  const m = p && /\bmdx-p-(\d+)\b/.exec(p.className);
  if (!m) return null;
  const rect = p.getBoundingClientRect();
  return { paragraph: Number(m[1]), after: y > rect.top + rect.height / 2, rect };
}

// Desplaza solo el visor (no la página) para que se vea la imagen
function scrollWithin(host, img) {
  const h = host.getBoundingClientRect(), r = img.getBoundingClientRect();
  host.scrollTop += r.top - h.top - (host.clientHeight - r.height) / 2;
}

// Visor del documento (.docx u .odt) que se está editando: el documento pintado como
// HTML, con sus ecuaciones resaltadas; pulsar una es elegirla. items son las
// ecuaciones de la sesión (con index, editing y modified): solo se pueden pulsar las
// que tienen metadatos.
//
// Con placing, pulsar no elige: coloca una ecuación nueva entre dos párrafos
// (onPlace({ paragraph, after })); Escape lo cancela (onCancelPlace).
//
// El documento se pinta cuando cambia drawn (se ha leído de nuevo el archivo); los
// guardados de la app solo cambian la imagen de la ecuación editada: en un documento
// largo, volver a pintarlo todo tardaría segundos.
export function DocViewer({ name, kind, bytes, drawn, items, onSelect, onFailed, placing, onPlace, onCancelPlace }) {
  const { t } = useLanguage();
  const hostRef = useRef(null);
  const stageRef = useRef(null);
  const [mark, setMark] = useState(null);           // línea donde iría la ecuación nueva
  const [state, setState] = useState('loading');   // 'loading' | 'ready' | 'error'
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const bytesRef = useRef(bytes);
  bytesRef.current = bytes;
  const drawnItems = useRef(new Map());             // index -> key de la imagen pintada
  const firstPaint = useRef(true);
  const [pageOf, setPageOf] = useState(() => new Map());
  const [navHidden, setNavHidden] = useState(() => { try { return localStorage.getItem(NAV_KEY) === '1'; } catch { return false; } });
  const toggleNav = () => setNavHidden(h => {
    try { localStorage.setItem(NAV_KEY, h ? '0' : '1'); } catch { /* sin almacenamiento */ }
    return !h;
  });

  useEffect(() => {
    let cancelled = false;
    // Antes de ocultarlo mientras se pinta: oculto, el visor ya no tiene desplazamiento
    const scroll = hostRef.current?.scrollTop ?? 0;
    setState('loading');
    const items = itemsRef.current;
    RENDERERS[kind]().then(async ({ render, mounted }) => {
      const nodes = await render(bytesRef.current);
      if (cancelled || !hostRef.current) return;
      const host = hostRef.current;
      host.replaceChildren(...nodes);
      host.hidden = false;           // lo que queda por hacer necesita medir
      mounted?.(host);
      labelPages(host, SLIDES.has(kind) ? t.docSlide : t.docPage);
      setPageOf(pagesOfImages(host));
      drawnItems.current = new Map(items.map(i => [i.index, itemImage(i)?.key]));
      if (!firstPaint.current) host.scrollTop = scroll;   // recargado: seguir donde estaba
      setState('ready');
    }).catch(e => {
      console.error(e);
      if (!cancelled) { setState('error'); onFailed?.(); }
    });
    return () => { cancelled = true; };
  }, [drawn, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  // Marcar las ecuaciones (editables, la que se edita, las modificadas) y poner al
  // día las imágenes de las que se han guardado
  useEffect(() => {
    if (state !== 'ready') return;
    const host = hostRef.current;
    const byIndex = new Map(items.map(i => [i.index, i]));
    let editing = null;
    for (const img of host.querySelectorAll('img.mdx-eq')) {
      const index = imageIndex(img);
      const item = byIndex.get(index);
      img.classList.toggle('mdx-editable', !!item);
      img.classList.toggle('mdx-editing',  !!item?.editing);
      img.classList.toggle('mdx-modified', !!item?.modified);
      if (!item) continue;
      img.tabIndex = 0;
      img.setAttribute('role', 'button');
      img.title = item.eqName ? `${item.eqName} · ${item.latex}` : item.latex;
      const image = itemImage(item);
      if (image && drawnItems.current.get(index) !== image.key) {
        patchImage(img, image);
        drawnItems.current.set(index, image.key);
      }
      if (item.editing && !editing) editing = img;
    }
    // La primera vez, la ecuación que se estaba editando (al reanudar), a la vista
    if (firstPaint.current) { firstPaint.current = false; if (editing) scrollWithin(host, editing); }
  }, [state, items]);

  // Navegador: llevar a la ecuación en el visor y resaltarla un momento
  const goTo = item => {
    const host = hostRef.current;
    const img = host?.querySelector(`img.mdx-eq-${item.index}`);
    if (!img) return;
    scrollWithin(host, img);
    img.classList.remove('mdx-flash');
    void img.offsetWidth;             // para que la animación vuelva a empezar
    img.classList.add('mdx-flash');
    setTimeout(() => img.classList.remove('mdx-flash'), 1600);
  };
  // Colocar una ecuación nueva
  useEffect(() => {
    if (!placing) { setMark(null); return; }
    const onKey = e => { if (e.key === 'Escape') onCancelPlace?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [placing]); // eslint-disable-line react-hooks/exhaustive-deps

  const slides = SLIDES.has(kind);
  const showMark = e => {
    if (slides) {
      const point = placing && pointAt(hostRef.current, e.target, e.clientX, e.clientY);
      const stage = stageRef.current.getBoundingClientRect();
      setMark(point ? { point: true, top: e.clientY - stage.top, left: e.clientX - stage.left } : null);
      return;
    }
    const place = placing && placeAt(hostRef.current, e.target, e.clientY);
    if (!place) { setMark(null); return; }
    const stage = stageRef.current.getBoundingClientRect();
    const host  = hostRef.current.getBoundingClientRect();
    const left  = Math.max(place.rect.left, host.left);
    setMark({
      top:   (place.after ? place.rect.bottom : place.rect.top) - stage.top,
      left:  left - stage.left,
      width: Math.min(place.rect.right, host.right - 14) - left,
    });
  };

  const hasNav = items.length > 0;
  const showNav = state === 'ready' && hasNav && !navHidden;

  const pickFrom = target => {
    const img = target.closest?.('img.mdx-editable');
    const item = img && itemsRef.current.find(i => i.index === imageIndex(img));
    if (item) onSelect(item);
  };

  return (
    <div className="doc-viewer">
      {/* El botón del navegador, a la izquierda: con el navegador abierto, justo encima de él */}
      <div className={`svg-picker-header doc-viewer-header${showNav ? ' with-nav' : ''}`}>
        {state === 'ready' && hasNav && (
          <div className="doc-nav-cell">
            <button className={`act-btn doc-nav-toggle${showNav ? ' on' : ''}`} onClick={toggleNav}
                    title={showNav ? t.navHide : t.navShow} aria-pressed={showNav}>
              <Icon name="list-numbers" />{t.navTitle}
            </button>
          </div>
        )}
        <span className={`doc-viewer-title${placing ? ' placing' : ''}`}>{placing ? (slides ? t.docPlaceHintSlide : t.docPlaceHint) : t.docViewerTitle(name, items.length)}</span>
      </div>
      {state === 'loading' && <div className="doc-viewer-msg"><Icon name="loader-2" />{t.docViewerLoading}</div>}
      {state === 'error' && <div className="doc-viewer-msg err">{t.docViewerError}</div>}
      <div className={`doc-viewer-main${showNav ? ' with-nav' : ''}`}>
        {showNav && (
          <EquationNavigator items={items} pageOf={pageOf} thumb={itemImage} onGo={goTo} />
        )}
        <div className="doc-viewer-stage" ref={stageRef}>
          <div
            ref={hostRef}
            className={`doc-viewer-body${placing ? ' placing' : ''}`}
            hidden={state !== 'ready'}
            onClick={e => {
              if (!placing) { pickFrom(e.target); return; }
              e.preventDefault();
              if (slides) {
                const point = pointAt(hostRef.current, e.target, e.clientX, e.clientY);
                if (point) onPlace(point);
                return;
              }
              const place = placeAt(hostRef.current, e.target, e.clientY);
              if (place) onPlace({ paragraph: place.paragraph, after: place.after });
            }}
            onMouseMove={placing ? showMark : undefined}
            onMouseLeave={() => setMark(null)}
            onScroll={placing ? () => setMark(null) : undefined}
            onKeyDown={e => { if (!placing && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pickFrom(e.target); } }}
          />
          {placing && mark && (mark.point ? (
            <div className="doc-place-point" style={{ top: mark.top, left: mark.left }} aria-hidden="true">
              <span>{t.docPlaceHere}</span>
            </div>
          ) : (
            <div className="doc-place-mark" style={{ top: mark.top, left: mark.left, width: mark.width }} aria-hidden="true">
              <span>{t.docPlaceHere}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
