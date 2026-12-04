import { useLanguage } from '../i18n/LanguageContext';

const CHANGELOG_URL = 'https://github.com/jfCoronel/matheditor/blob/main/CHANGELOG.md';

export function Footer() {
  const { t } = useLanguage();
  return (
    <footer>
      MathEditor{' '}
      <a href={CHANGELOG_URL} target="_blank" rel="noopener" title={t.changelogTitle}>v {__APP_VERSION__}</a>
      {' '}{t.developedBy} <a href="http://jfc.us.es" target="_blank" rel="noopener">jfCoronel</a>
      · {t.renderedWith}{' '}<a href="https://www.mathjax.org/" target="_blank" rel="noopener">MathJax 4.1</a>
      · {t.editedWith}{' '}<a href="https://codemirror.net" target="_blank" rel="noopener">CodeMirror</a>
    </footer>
  );
}
