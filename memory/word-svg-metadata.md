---
name: word-svg-metadata
description: Word strips SVG <metadata> blocks; all recoverable data must live in the root id attribute
metadata:
  type: project
---

Word (docx/pptx) strips the SVG `<metadata>` block entirely when embedding or re-exporting SVGs. The root element's `id` attribute IS preserved.

**Solution**: encode all metadata in the `id` using format `lxs2-{base64url(JSON)}` where JSON = `{ f, m, s, ff, n, fn, c, d }` (formula, mode, fontSize, fontFamily, name, fileName, color, display). `c` is only written when not black and `d: 0` only when inline, so default SVGs are unchanged.

`<metadata>` is kept for non-Word tools (LibreOffice, Inkscape) that do respect it.

**Why:** Discovered when testing SVG recovery from Word — names, font sizes and font families were not being restored despite being stored in `<metadata>`.

**How to apply:** Any new per-SVG metadata field must be encoded in BOTH `<metadata>` AND the `lxs2-` id. The loader (`parseSvgForLatex`) reads `<metadata>` first, then falls back to the id if metadata was stripped.

PNGs (download, "Copiar PNG", docx fallback) carry the same `lxs2-…` string in a `tEXt` chunk keyed `lxs2` (plus the bare source under `LaTeX`), so they can be reopened too; `parsePngForLatex` reads them. Checked in December 2026: LibreOffice keeps the PNG bytes intact (HTML import, saved as docx/odt), and Word keeps them when the PNG is pasted with "Copiar → PNG" and the docx is saved, so the equation is recovered by dropping the docx in the editor.

Key files:
- `src/utils/svgUtils.js` — `encodeMetadataId`, `injectFilenameInSvg`, `addPngMetadataId`
- `src/utils/svgLoader.js` — `decodeLatexId`, `parseSvgForLatex`, `parsePngForLatex`
