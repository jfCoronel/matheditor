import { useLanguage } from '../i18n/LanguageContext';
import { Icon } from './Icon';

// Barra de la edición de ecuaciones dentro de un documento: qué documento y qué
// ecuación se están editando, y las acciones sobre él.
// saveState: 'saving' | 'saved' | 'error' | null (la ecuación aún no se ha tocado)
// Formatos en los que la ecuación se elige en el documento y no en una lista
export const VIEWER_KINDS = new Set(['docx', 'odt', 'pptx', 'odp']);

const SAVE_ICON = { saving: 'loader-2', saved: 'check', error: 'alert-triangle' };

// canInsert: hay visor, donde se elige el sitio de la ecuación nueva; placing: se está eligiendo
export function DocEditBar({ doc, onClose, onUndo, saveState, canInsert, placing, onInsert, onCancelInsert, onDelete }) {
  const { t } = useLanguage();
  const { session, resume, busy } = doc;

  if (!session && resume) {
    return (
      <div className="doc-edit-bar">
        <Icon name="file-type-docx" />
        <span className="doc-edit-title">{t.docResumeTitle(resume.name)}</span>
        <span className="actions-spacer" />
        <button className="act-btn primary" onClick={doc.doResume} disabled={busy}>
          <Icon name="arrow-back-up" />{t.docResume}
        </button>
        <button className="act-btn" onClick={doc.close} disabled={busy}>
          <Icon name="x" />{t.docClose}
        </button>
      </div>
    );
  }
  if (!session) return null;

  const current = session.equations.find(e => e.index === session.index);
  const label = current ? (current.eqName ?? current.latex) : null;

  return (
    <div className={`doc-edit-bar${session.stale ? ' stale' : ''}`}>
      <Icon name="file-type-docx" />
      <span className="doc-edit-title">
        {t.docEditing(session.name)}
        {label && <span className="doc-edit-eq"> · {t.docEquation(label.length > 40 ? label.slice(0, 40) + '…' : label)}</span>}
      </span>
      <span className="actions-spacer" />
      {session.stale ? (
        <button className="act-btn primary" onClick={doc.reload} disabled={busy}>
          <Icon name="arrow-back-up" />{t.docReload}
        </button>
      ) : saveState && (
        <span className={`doc-save-state ${saveState}`} title={t.docAutoSaveTitle}>
          <Icon name={SAVE_ICON[saveState]} />{t.docSaveState[saveState]}
        </span>
      )}
      {canInsert && !session.stale && (placing ? (
        <button className="act-btn primary" onClick={onCancelInsert} disabled={busy} title={t.docPlaceHint}>
          <Icon name="x" />{t.docInsertCancel}
        </button>
      ) : (
        <button className="act-btn" onClick={onInsert} disabled={busy} title={t.docInsertTitle}>
          <Icon name="plus" />{t.docInsert}
        </button>
      ))}
      {current && !session.stale && !placing && (
        <button className="act-btn" onClick={onDelete} disabled={busy} title={t.docDeleteTitle}>
          <Icon name="trash" />{t.docDelete}
        </button>
      )}
      {session.history.length > 0 && (
        <button className="act-btn" onClick={onUndo} disabled={busy} title={t.docUndoTitle}>
          <Icon name="arrow-back-up" />{t.docUndo(session.history.length)}
        </button>
      )}
      <button className="act-btn" onClick={onClose} disabled={busy} title={t.docCloseTitle}>
        <Icon name="x" />{t.docClose}
      </button>
    </div>
  );
}
