import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import { Icon } from './Icon';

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

// Visor del documento (.docx u .odt) que se está editando: el documento pintado como HTML, con sus
// ecuaciones resaltadas; pulsar una es elegirla. items son los de la lista (con
// index, editing y modified), así que solo se pueden pulsar las que tienen metadatos.
export function DocViewer({ name, kind, bytes, items, onSelect, onClose, onShowList }) {
  const { t } = useLanguage();
  const hostRef = useRef(null);
  const [state, setState] = useState('loading');   // 'loading' | 'ready' | 'error'
  const itemsRef = useRef(items);
  itemsRef.current = items;

  // Pintar el documento (solo cuando cambian sus bytes)
  useEffect(() => {
    let cancelled = false;
    setState('loading');
    RENDERERS[kind]().then(async ({ render, mounted }) => {
      const nodes = await render(bytes);
      if (cancelled || !hostRef.current) return;
      const host = hostRef.current;
      host.replaceChildren(...nodes);
      host.hidden = false;           // lo que queda por hacer necesita medir
      mounted?.(host);
      labelPages(host, t.docPage);
      setState('ready');
    }).catch(e => {
      console.error(e);
      if (!cancelled) setState('error');
    });
    return () => { cancelled = true; };
  }, [bytes, kind]);

  // Marcar las ecuaciones: editables, la que se edita y las modificadas
  useEffect(() => {
    if (state !== 'ready') return;
    const byIndex = new Map(items.map(i => [i.index, i]));
    let editing = null;
    for (const img of hostRef.current.querySelectorAll('img.mdx-eq')) {
      const item = byIndex.get(imageIndex(img));
      img.classList.toggle('mdx-editable', !!item);
      img.classList.toggle('mdx-editing',  !!item?.editing);
      img.classList.toggle('mdx-modified', !!item?.modified);
      if (item) {
        img.tabIndex = 0;
        img.setAttribute('role', 'button');
        img.title = item.eqName ? `${item.eqName} · ${item.latex}` : item.latex;
      }
      if (item?.editing && !editing) editing = img;
    }
    editing?.scrollIntoView({ block: 'center' });
  }, [state, items]);

  const pickFrom = target => {
    const img = target.closest?.('img.mdx-editable');
    const item = img && itemsRef.current.find(i => i.index === imageIndex(img));
    if (item) onSelect(item);
  };

  const count = items.length;

  return (
    <div className="doc-viewer">
      <div className="svg-picker-header">
        <span className="doc-viewer-title">{t.docViewerTitle(name, count)}</span>
        <button className="svg-picker-close" onClick={onClose} aria-label={t.close}>
          <Icon name="x" />
        </button>
      </div>
      {state === 'loading' && <div className="doc-viewer-msg"><Icon name="loader-2" />{t.docViewerLoading}</div>}
      {state === 'error' && (
        <div className="doc-viewer-msg err">
          {t.docViewerError}
          <button className="act-btn" onClick={onShowList}><Icon name="list-search" />{t.docChooseOther}</button>
        </div>
      )}
      <div
        ref={hostRef}
        className="doc-viewer-body"
        hidden={state !== 'ready'}
        onClick={e => pickFrom(e.target)}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickFrom(e.target); } }}
      />
    </div>
  );
}
