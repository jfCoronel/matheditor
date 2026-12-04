import { useMemo, useState, useEffect, useRef } from 'react';
import { useLanguage } from '../i18n/LanguageContext';

// Navegador de ecuaciones del visor: todas las del documento, en orden, con su
// miniatura, su nombre y su página. Pulsar una solo lleva hasta ella en el visor
// (y la resalta); para editarla se pulsa en el documento, como siempre.
//
//   items:  ecuaciones de la sesión (index, eqName, latex, editing, modified…)
//   pageOf: Map índice -> número de página en el visor
//   thumb:  item -> { src, widthPt, heightPt } de su imagen
export function EquationNavigator({ items, pageOf, thumb, onGo }) {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const listRef = useRef(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(i => `${i.eqName ?? ''} ${i.latex ?? ''}`.toLowerCase().includes(q));
  }, [items, query]);

  // La que se edita, a la vista dentro del navegador
  const editing = items.find(i => i.editing)?.index;
  useEffect(() => {
    if (editing == null) return;
    const el = listRef.current?.querySelector(`[data-index="${editing}"]`);
    const list = listRef.current;
    if (!el || !list) return;
    const l = list.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (r.top < l.top || r.bottom > l.bottom) list.scrollTop += r.top - l.top - (list.clientHeight - r.height) / 2;
  }, [editing]);

  return (
    <nav className="eq-nav" aria-label={t.navTitle}>
      <input
        type="search"
        className="svg-picker-search eq-nav-search"
        value={query}
        onChange={e => setQuery(e.target.value)}
        placeholder={t.navSearch}
      />
      <ol className="eq-nav-list" ref={listRef}>
        {filtered.map(item => {
          const page = pageOf.get(item.index);
          const image = thumb(item);
          // Todas a la misma escala, la del documento, salvo las muy altas. Sin mínimo:
          // una de una sola línea (∇·B = 0) salía al doble que las que llevan fracciones
          const size = image?.heightPt ? { height: `min(${image.heightPt * 0.85}pt, 40px)`, width: 'auto' } : undefined;
          return (
            <li key={item.index}>
              <button
                data-index={item.index}
                className={`eq-nav-item${item.editing ? ' editing' : ''}${item.modified ? ' modified' : ''}`}
                onClick={() => onGo(item)}
                title={item.latex ?? ''}
              >
                <span className="eq-nav-meta">
                  <span className="eq-nav-num">{item.index + 1}</span>
                  {page != null && <span className="eq-nav-page">{t.navPage(page)}</span>}
                  {item.eqName && <span className="eq-nav-name">{item.eqName}</span>}
                </span>
                {image && <img className="eq-nav-thumb" src={image.src} style={size} alt={item.latex ?? ''} loading="lazy" />}
              </button>
            </li>
          );
        })}
        {filtered.length === 0 && <li className="eq-nav-empty">{t.noSearchResults}</li>}
      </ol>
    </nav>
  );
}
