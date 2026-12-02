import { useLanguage } from '../i18n/LanguageContext';
import { ActionButtons } from './ActionButtons';
import { Icon } from './Icon';

export function Preview({
  mjReady, svgHtml, error, onDownloadSvg, onDownloadPng, onCopySvg, onCopyPng, onCopyMathml,
  fontSize, onFontSizeChange, font, onFontChange, color, onColorChange, display, onDisplayChange,
}) {
  const { t } = useLanguage();
  let content;

  if (!mjReady) {
    content = (
      <div className="mj-loading">
        <Icon name="loader" />
        {t.loadingMathJax}
      </div>
    );
  } else if (error) {
    content = (
      <span className="preview-error">
        <Icon name="alert-triangle" />
        <br />
        {error}
      </span>
    );
  } else if (svgHtml) {
    content = <div dangerouslySetInnerHTML={{ __html: svgHtml }} />;
  } else {
    content = <span className="preview-placeholder">{t.writePlaceholder}</span>;
  }

  return (
    <div className="panel">
      <div className="panel-label-row">
        <div className="panel-label">{t.panelPreview}</div>
        <ActionButtons
          onDownloadSvg={onDownloadSvg}
          onDownloadPng={onDownloadPng}
          color={color}
          onColorChange={onColorChange}
          display={display}
          onDisplayChange={onDisplayChange}
          onCopySvg={onCopySvg}
          onCopyPng={onCopyPng}
          onCopyMathml={onCopyMathml}
          canExport={!!svgHtml && !error}
          fontSize={fontSize}
          onFontSizeChange={onFontSizeChange}
          font={font}
          onFontChange={onFontChange}
        />
      </div>
      <div id="preview-box">{content}</div>
    </div>
  );
}
