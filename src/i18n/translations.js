export const translations = {
  es: {
    // Header
    appTitle: 'Math Editor → SVG',
    toggleToDark: 'Cambiar a modo oscuro',
    toggleToLight: 'Cambiar a modo claro',
    modeDark: 'Modo oscuro',
    modeLight: 'Modo claro',
    switchLanguage: 'Switch to English',

    // LatexInput
    panelSource: 'Fuente',
    clearContent: 'Borrar contenido',
    copyCode: (mode) => `Copiar el código ${mode} al portapapeles`,
    copied: '¡Copiado!',
    examplesPlaceholder: 'Ejemplos de ecuaciones…',
    placeholderLatex: 'Escribe tu ecuación en LaTeX aquí... Por ejemplo: E = mc^2',
    placeholderAsciimath: 'Escribe tu ecuación en ASCIIMath aquí... Por ejemplo: E = m c^2',

    // Preview
    panelPreview: 'Imagen',
    loadingMathJax: 'Cargando MathJax...',
    writePlaceholder: 'Escribe una ecuación...',

    // ActionButtons
    download: 'Descargar',
    copy: 'Copiar',
    formatLabel: (action) => `Formato para ${action.toLowerCase()}`,
    downloadSvgTitle: 'Descargar como SVG vectorial, con el código dentro para volver a editarla',
    downloadPngTitle: 'Descargar como imagen PNG de alta resolución, con el código dentro para volver a editarla',
    styleLabel: 'Estilo',
    styleTitle: 'En bloque, la ecuación va sola en su línea; en línea, se compone más compacta para ir dentro del texto',
    styleDisplay: 'Bloque',
    styleInline: 'En línea',
    colorLabel: 'Color',
    colorTitle: 'Color de la ecuación exportada',
    colorOther: 'Otro color…',
    copySvgTitle: 'Copia la ecuación en vectorial para pegarla en Pages o LibreOffice. Word no la muestra: para Word elige PNG',
    copyPngTitle: 'Copia la ecuación como imagen PNG de alta resolución para pegarla en Word o LibreOffice. En Pages se pega demasiado grande: allí elige SVG',
    copyMathmlTitle: 'Copia la ecuación en MathML: en Word se pega como ecuación editable',
    copiedSvg: '✓ SVG copiado: pégalo en Pages o LibreOffice (Word no lo muestra)',
    copiedPng: '✓ PNG copiado: pégalo en Word o LibreOffice (en Pages sale demasiado grande)',
    copiedMathml: '✓ MathML copiado: en Word se pega como ecuación editable',
    copyUnsupported: 'Este navegador no permite copiar al portapapeles',
    copyFailed: (msg) => `No se pudo copiar: ${msg}`,
    equationName: 'Nombre',
    equationNamePlaceholder: 'Nombre de la ecuación',
    saveAsPrompt: 'Nombre del archivo:',
    fontSize: 'Tamaño',
    fontFace: 'Fuente',
    fontDefault: 'defecto',
    fontClassic: 'clásica',

    // SvgPicker
    selectEquation: 'Selecciona la ecuación a recuperar',
    close: 'Cerrar',
    noLatexMeta: 'sin metadatos LaTeX',
    viewSvgContent: 'Ver contenido SVG (diagnóstico)',
    fromSource: 'de',
    searchPlaceholder: 'Buscar por nombre…',
    noSearchResults: 'Ninguna ecuación coincide con la búsqueda.',

    // DropZone
    dropZoneLabel: 'Arrastra un SVG o un PNG aquí para recuperar el LaTeX',
    dropZonePre: 'Arrastra aquí un',
    dropZoneMid: 'o un documento',
    dropZonePost: 'para extraer las ecuaciones',

    // ConvertDoc
    convertSectionTitle: 'Conversor automático de documentos',
    convertToSvgButton: 'Código → SVG',
    convertToCodeButton: 'SVG, PNG → código',
    saveDocButton: 'Guardar documento',
    convertingShort: 'Procesando…',
    convertDocHint: 'Word (.docx) o Writer (.odt) · $$…$$ (LaTeX) y $$$…$$$ (AsciiMath) → imágenes SVG, y de imágenes SVG o PNG → código · se guarda como *_svg o *_code junto al original',
    unsupportedDoc: (ext) => `Formato no soportado: .${ext} — solo .docx y .odt`,
    convertingDoc: (name) => `Procesando ${name}…`,
    convertingProgress: (done, total) => `Convirtiendo ecuaciones… ${done}/${total}`,
    revertingProgress: (done, total) => `Recuperando ecuaciones… ${done}/${total}`,
    noEquationsInDoc: 'No se encontró ninguna ecuación entre $$…$$ ni $$$…$$$',
    noSvgEquationsInDoc: 'No hay ninguna ecuación de MathEditor (SVG o PNG) que recuperar en este documento',
    savedAs: (name) => `guardado como ${name}`,
    saveCancelled: 'Guardado cancelado — el documento convertido sigue listo',
    saveNeedsClick: (name) => `${name} listo — pulsa «Guardar documento» para elegir dónde`,
    conversionDone: (ok, failed) => {
      const hechas = `${ok} ${ok === 1 ? 'ecuación convertida' : 'ecuaciones convertidas'}`;
      return failed
        ? `${hechas} · ${failed} con ${failed === 1 ? 'error' : 'errores'}: revisa los comentarios del documento`
        : `✓ ${hechas}`;
    },
    revertDone: (ok, skipped) => {
      const hechas = `${ok} ${ok === 1 ? 'ecuación recuperada' : 'ecuaciones recuperadas'}`;
      return skipped
        ? `✓ ${hechas} · ${skipped} ${skipped === 1 ? 'imagen sin metadatos, intacta' : 'imágenes sin metadatos, intactas'}`
        : `✓ ${hechas}`;
    },

    // Footer
    developedBy: 'desarrollado por',
    renderedWith: 'Renderizado con',
    editedWith: 'Editado con',

    // Status — App.jsx
    mathJaxNotReady: 'MathJax aún no está listo...',
    invalidAsciimath: 'Sintaxis ASCIIMath inválida — revisa la expresión',
    invalidLatex: 'Sintaxis LaTeX inválida — revisa la expresión',
    noSvgGenerated: 'MathJax no generó ningún SVG',
    rendered: (chars) => `✓ Renderizado · ${chars} chars · SVG listo para exportar`,
    nothingToDownload: 'Nada que descargar',
    downloaded: (name) => `✓ Descargado: ${name}`,
    formulaRecovered: (formula) => `✓ Fórmula recuperada: ${formula}`,
    noFormulaMetadata: (name) => `"${name}" no contiene metadatos de fórmula (no fue generado con este editor).`,
    selectSvgFile: 'Selecciona un archivo .svg o .png',
    errorParsingSvg: (msg) => `Error al analizar el SVG: ${msg}`,
    errorReadingFile: 'Error al leer el archivo.',
    extractingSvgs: 'Extrayendo ecuaciones del documento…',
    noSvgsFound: 'No se encontraron ecuaciones en el documento.',
    svgsFound: (n) => `Se encontraron ${n} ecuaciones — selecciona una:`,
    errorProcessingDoc: (msg) => `Error al procesar el documento: ${msg}`,
    defaultEquationName: 'ecuacion',

    // InstallPrompt
    installApp: 'Instala MathEditor para usarla sin conexión',
    install: 'Instalar',

    // HandwritingPanel
    hwOpen: 'Escribir la ecuación a mano (lápiz, dedo o ratón) y convertirla con Gemini',
    hwOpenShort: 'A mano',
    hwTitle: 'Escribir a mano',
    hwSettings: 'Configuración de Gemini',
    hwPen: 'Lápiz',
    hwEraser: 'Borrador',
    hwUndo: 'Deshacer',
    hwClear: 'Borrar todo',
    hwRecognize: 'Reconocer',
    hwCancel: 'Cancelar',
    hwAccept: 'Aceptar',
    hwResult: (mode) => `Código ${mode} reconocido (puedes corregirlo)`,
    hwReplaceNote: 'Al aceptar, sustituye el contenido del editor',
    hwTrying: (model) => `Reconociendo con ${model}…`,
    hwOtherModel: (failed, model) => `${failed} no ${failed.includes(',') ? 'estaban disponibles' : 'estaba disponible'}; se ha usado ${model}.`,
    hwUseModel: 'Usar siempre este',
    hwNoKey: 'Para reconocer la escritura hace falta una API key de Gemini (gratuita). Se guarda solo en este navegador.',
    hwErrorKey: 'La API key de Gemini no es válida o no tiene permiso.',
    hwErrorBusy: (models, detail) => `Ningún modelo ha respondido (${models})${detail ? ': ' + detail : ''}. Prueba de nuevo en un momento.`,
    hwErrorEmpty: 'Gemini no ha devuelto ninguna expresión. Prueba a escribir más grande o más claro.',
    hwError: (msg) => `Error al reconocer: ${msg}`,
    hwKeyLabel: 'API key',
    hwKeySaved: (end) => `guardada (…${end})`,
    hwKeySave: 'Guardar',
    hwKeyDelete: 'Borrar',
    hwModelLabel: 'Modelo',
    hwSearchModels: 'Buscar modelos',
    hwSearching: 'Buscando…',
    hwRestoreModels: 'Restaurar lista',
    hwModelsFound: (n) => `✓ ${n} ${n === 1 ? 'modelo disponible' : 'modelos disponibles'} para esta key`,
    hwNoModels: 'Esta key no tiene ningún modelo Flash disponible.',
    hwKeyHelp: 'La key es tuya: se guarda solo en este navegador y la imagen va directamente a Google. Puedes conseguirla gratis en',
  },

  en: {
    // Header
    appTitle: 'Math Editor → SVG',
    toggleToDark: 'Switch to dark mode',
    toggleToLight: 'Switch to light mode',
    modeDark: 'Dark mode',
    modeLight: 'Light mode',
    switchLanguage: 'Cambiar a español',

    // LatexInput
    panelSource: 'Source',
    clearContent: 'Clear content',
    copyCode: (mode) => `Copy the ${mode} code to the clipboard`,
    copied: 'Copied!',
    examplesPlaceholder: 'Equation examples…',
    placeholderLatex: 'Type your LaTeX equation here... For example: E = mc^2',
    placeholderAsciimath: 'Type your ASCIIMath equation here... For example: E = m c^2',

    // Preview
    panelPreview: 'Image',
    loadingMathJax: 'Loading MathJax...',
    writePlaceholder: 'Type an equation...',

    // ActionButtons
    download: 'Download',
    copy: 'Copy',
    formatLabel: (action) => `Format to ${action.toLowerCase()}`,
    downloadSvgTitle: 'Download as a vector SVG, with the code inside so it can be edited again',
    downloadPngTitle: 'Download as a high-resolution PNG image, with the code inside so it can be edited again',
    styleLabel: 'Style',
    styleTitle: 'Display puts the equation on its own line; inline typesets it more compactly to sit within text',
    styleDisplay: 'Display',
    styleInline: 'Inline',
    colorLabel: 'Color',
    colorTitle: 'Color of the exported equation',
    colorOther: 'Other color…',
    copySvgTitle: 'Copy the equation as vector graphics to paste into Pages or LibreOffice. Word does not display it: choose PNG for Word',
    copyPngTitle: 'Copy the equation as a high-resolution PNG to paste into Word or LibreOffice. Pages pastes it too large: choose SVG there',
    copyMathmlTitle: 'Copy the equation as MathML: Word pastes it as an editable equation',
    copiedSvg: '✓ SVG copied: paste it into Pages or LibreOffice (Word does not display it)',
    copiedPng: '✓ PNG copied: paste it into Word or LibreOffice (Pages pastes it too large)',
    copiedMathml: '✓ MathML copied: Word pastes it as an editable equation',
    copyUnsupported: 'This browser does not allow copying to the clipboard',
    copyFailed: (msg) => `Could not copy: ${msg}`,
    equationName: 'Name',
    equationNamePlaceholder: 'Equation name',
    saveAsPrompt: 'File name:',
    fontSize: 'Size',
    fontFace: 'Font',
    fontDefault: 'default',
    fontClassic: 'classic',

    // SvgPicker
    selectEquation: 'Select the equation to recover',
    close: 'Close',
    noLatexMeta: 'no LaTeX metadata',
    viewSvgContent: 'View SVG content (debug)',
    fromSource: 'from',
    searchPlaceholder: 'Search by name…',
    noSearchResults: 'No equation matches the search.',

    // DropZone
    dropZoneLabel: 'Drag an SVG or PNG here to recover the LaTeX',
    dropZonePre: 'Drag a',
    dropZoneMid: 'or a',
    dropZonePost: 'document here to extract equations',

    // ConvertDoc
    convertSectionTitle: 'Automatic document converter',
    convertToSvgButton: 'Code → SVG',
    convertToCodeButton: 'SVG, PNG → code',
    saveDocButton: 'Save document',
    convertingShort: 'Processing…',
    convertDocHint: 'Word (.docx) or Writer (.odt) · $$…$$ (LaTeX) and $$$…$$$ (AsciiMath) → SVG images, and SVG or PNG images → code · saved as *_svg or *_code next to the original',
    unsupportedDoc: (ext) => `Unsupported format: .${ext} — only .docx and .odt`,
    convertingDoc: (name) => `Processing ${name}…`,
    convertingProgress: (done, total) => `Converting equations… ${done}/${total}`,
    revertingProgress: (done, total) => `Recovering equations… ${done}/${total}`,
    noEquationsInDoc: 'No equation found between $$…$$ or $$$…$$$',
    noSvgEquationsInDoc: 'This document has no MathEditor equation (SVG or PNG) to recover',
    savedAs: (name) => `saved as ${name}`,
    saveCancelled: 'Save cancelled — the converted document is still ready',
    saveNeedsClick: (name) => `${name} is ready — click “Save document” to choose where`,
    conversionDone: (ok, failed) => {
      const doneMsg = `${ok} equation${ok === 1 ? '' : 's'} converted`;
      return failed
        ? `${doneMsg} · ${failed} with error${failed === 1 ? '' : 's'}: check the comments in the document`
        : `✓ ${doneMsg}`;
    },
    revertDone: (ok, skipped) => {
      const doneMsg = `${ok} equation${ok === 1 ? '' : 's'} recovered`;
      return skipped
        ? `✓ ${doneMsg} · ${skipped} image${skipped === 1 ? '' : 's'} without metadata, left untouched`
        : `✓ ${doneMsg}`;
    },

    // Footer
    developedBy: 'developed by',
    renderedWith: 'Rendered with',
    editedWith: 'Edited with',

    // Status — App.jsx
    mathJaxNotReady: 'MathJax is not ready yet...',
    invalidAsciimath: 'Invalid ASCIIMath syntax — check the expression',
    invalidLatex: 'Invalid LaTeX syntax — check the expression',
    noSvgGenerated: 'MathJax did not generate any SVG',
    rendered: (chars) => `✓ Rendered · ${chars} chars · SVG ready to export`,
    nothingToDownload: 'Nothing to download',
    downloaded: (name) => `✓ Downloaded: ${name}`,
    formulaRecovered: (formula) => `✓ Formula recovered: ${formula}`,
    noFormulaMetadata: (name) => `"${name}" does not contain formula metadata (not generated with this editor).`,
    selectSvgFile: 'Select an .svg or .png file',
    errorParsingSvg: (msg) => `Error parsing SVG: ${msg}`,
    errorReadingFile: 'Error reading the file.',
    extractingSvgs: 'Extracting equations from document…',
    noSvgsFound: 'No equations found in the document.',
    svgsFound: (n) => `Found ${n} equations — select one:`,
    errorProcessingDoc: (msg) => `Error processing the document: ${msg}`,
    defaultEquationName: 'equation',

    // InstallPrompt
    installApp: 'Install MathEditor for offline use',
    install: 'Install',

    // HandwritingPanel
    hwOpen: 'Write the equation by hand (pen, finger or mouse) and convert it with Gemini',
    hwOpenShort: 'Handwrite',
    hwTitle: 'Handwriting',
    hwSettings: 'Gemini settings',
    hwPen: 'Pen',
    hwEraser: 'Eraser',
    hwUndo: 'Undo',
    hwClear: 'Clear all',
    hwRecognize: 'Recognize',
    hwCancel: 'Cancel',
    hwAccept: 'Accept',
    hwResult: (mode) => `Recognized ${mode} code (you can edit it)`,
    hwReplaceNote: 'Accepting replaces the editor content',
    hwTrying: (model) => `Recognizing with ${model}…`,
    hwOtherModel: (failed, model) => `${failed} ${failed.includes(',') ? 'were' : 'was'} not available; ${model} was used instead.`,
    hwUseModel: 'Always use this one',
    hwNoKey: 'Recognizing handwriting needs a (free) Gemini API key. It is stored only in this browser.',
    hwErrorKey: 'The Gemini API key is not valid or lacks permission.',
    hwErrorBusy: (models, detail) => `No model answered (${models})${detail ? ': ' + detail : ''}. Try again in a moment.`,
    hwErrorEmpty: 'Gemini returned no expression. Try writing larger or more clearly.',
    hwError: (msg) => `Recognition error: ${msg}`,
    hwKeyLabel: 'API key',
    hwKeySaved: (end) => `saved (…${end})`,
    hwKeySave: 'Save',
    hwKeyDelete: 'Delete',
    hwModelLabel: 'Model',
    hwSearchModels: 'Find models',
    hwSearching: 'Searching…',
    hwRestoreModels: 'Restore list',
    hwModelsFound: (n) => `✓ ${n} model${n === 1 ? '' : 's'} available for this key`,
    hwNoModels: 'This key has no Flash model available.',
    hwKeyHelp: 'The key is yours: it is stored only in this browser and the image goes straight to Google. Get one for free at',
  },
};
