import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import { Icon } from './Icon';
import { EquationNavigator } from './EquationNavigator';

// Cada visor se descarga al abrirlo por primera vez (el de .docx lleva docx-preview)
const RENDERERS = {
  docx: () => import('../utils/docViewer').then(m => ({ render: m.renderDocxForViewer })),
  odt:  () => import('../utils/odtViewer').then(m => ({ render: m.renderOdtForViewer, mounted: m.paginateByHeight })),
};
const imageIndex = img => {
  const m = /\bmdx-eq-(\d+)\b/.exec(img?.className ?? '');
  return m ? Number(m[1]) : null;
};

// El número bajo cada página, para orientarse como en Word o Writer
function labelPages(host, word) {
  host.querySelectorAll('.docx-wrapper > section.docx, .odt-page').forEach((page, i) => {
    const label = document.createElement('div');
    label.className = 'doc-page-label';
    label.textContent = `${word} ${i + 1}`;
    page.after(label);
  });
}

// La página (en el visor) de cada imagen de ecuación
function pagesOfImages(host) {
  const pageOf = new Map();
  host.querySelectorAll('.docx-wrapper > section.docx, .odt-page').forEach((page, i) => {
    for (const img of page.querySelectorAll('img.mdx-eq')) pageOf.set(imageIndex(img), i + 1);
  });
  return pageOf;
}

// El navegador sale en documentos largos: varias páginas o bastantes ecuaciones
const LONG_DOC = { pages: 2, equations: 6 };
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
// El documento se pinta cuando cambia drawn (se ha leído de nuevo el archivo); los
// guardados de la app solo cambian la imagen de la ecuación editada: en un documento
// largo, volver a pintarlo todo tardaría segundos.
export function DocViewer({ name, kind, bytes, drawn, items, onSelect, onFailed }) {
  const { t } = useLanguage();
  const hostRef = useRef(null);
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
    setState('loading');
    const items = itemsRef.current;
    RENDERERS[kind]().then(async ({ render, mounted }) => {
      const nodes = await render(bytesRef.current);
      if (cancelled || !hostRef.current) return;
      const host = hostRef.current;
      const scroll = host.scrollTop;
      host.replaceChildren(...nodes);
      host.hidden = false;           // lo que queda por hacer necesita medir
      mounted?.(host);
      labelPages(host, t.docPage);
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
  const pageCount = pageOf.size ? Math.max(...pageOf.values()) : 0;
  const isLong = pageCount >= LONG_DOC.pages || items.length >= LONG_DOC.equations;
  const showNav = state === 'ready' && isLong && !navHidden;

  const pickFrom = target => {
    const img = target.closest?.('img.mdx-editable');
    const item = img && itemsRef.current.find(i => i.index === imageIndex(img));
    if (item) onSelect(item);
  };

  return (
    <div className="doc-viewer">
      <div className="svg-picker-header">
        <span className="doc-viewer-title">{t.docViewerTitle(name, items.length)}</span>
        {state === 'ready' && isLong && (
          <button className={`act-btn doc-nav-toggle${showNav ? ' on' : ''}`} onClick={toggleNav}
                  title={showNav ? t.navHide : t.navShow} aria-pressed={showNav}>
            <Icon name="list-numbers" />{t.navTitle}
          </button>
        )}
      </div>
      {state === 'loading' && <div className="doc-viewer-msg"><Icon name="loader-2" />{t.docViewerLoading}</div>}
      {state === 'error' && <div className="doc-viewer-msg err">{t.docViewerError}</div>}
      <div className={`doc-viewer-main${showNav ? ' with-nav' : ''}`}>
        {showNav && (
          <EquationNavigator items={items} pageOf={pageOf} thumb={itemImage} onGo={goTo} />
        )}
        <div
          ref={hostRef}
          className="doc-viewer-body"
          hidden={state !== 'ready'}
          onClick={e => pickFrom(e.target)}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickFrom(e.target); } }}
        />
      </div>
    </div>
  );
}
