import {
  IconAlertTriangle, IconArrowBackUp, IconCheck, IconChevronUp, IconCode, IconCopy,
  IconDeviceFloppy, IconDownload, IconEraser, IconFileCode, IconFileSearch, IconFileTypeDocx,
  IconFileUpload, IconLayoutColumns, IconLayoutRows, IconListNumbers, IconListSearch, IconLoader, IconLoader2, IconMathFunction, IconPencil, IconPhoto, IconPlus,
  IconSettings, IconSparkles, IconTrash, IconWriting, IconX,
} from '@tabler/icons-react';

// Los iconos van en el bundle en lugar de la webfont del CDN: solo entran los que
// se usan, no dependen de una versión externa y funcionan sin conexión en la PWA.
// Para añadir uno: importarlo arriba y darle nombre aquí (el de la webfont, sin 'ti-').
const ICONS = {
  'alert-triangle': IconAlertTriangle,
  'arrow-back-up':  IconArrowBackUp,
  'check':          IconCheck,
  'chevron-up':     IconChevronUp,
  'code':           IconCode,
  'copy':           IconCopy,
  'device-floppy':  IconDeviceFloppy,
  'download':       IconDownload,
  'eraser':         IconEraser,
  'file-code':      IconFileCode,
  'file-search':    IconFileSearch,
  'file-type-docx': IconFileTypeDocx,
  'file-upload':    IconFileUpload,
  'layout-columns': IconLayoutColumns,
  'layout-rows':    IconLayoutRows,
  'list-numbers':   IconListNumbers,
  'list-search':    IconListSearch,
  'loader':         IconLoader,
  'loader-2':       IconLoader2,
  'math-function':  IconMathFunction,
  'pencil':         IconPencil,
  'photo':          IconPhoto,
  'plus':           IconPlus,
  'settings':       IconSettings,
  'sparkles':       IconSparkles,
  'trash':          IconTrash,
  'writing':        IconWriting,
  'x':              IconX,
};

// size="1em" para que el tamaño siga viniendo del font-size, como con la webfont
export function Icon({ name, className = '' }) {
  const Svg = ICONS[name];
  if (!Svg) throw new Error(`Icono desconocido: ${name}`);
  return <Svg size="1em" stroke={2} className={`ti ${className}`.trim()} aria-hidden="true" />;
}
