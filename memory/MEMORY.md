# Memory Index

- [Word SVG metadata survival](word-svg-metadata.md) — Word strips `<metadata>` but preserves the root `id` attribute; encode all recoverable data in `id` as `lxs2-{base64url(JSON)}`
- [Conversión por lotes de documentos](doc-batch-conversion.md) — delimitadores, numeración, orden de formatos y política ante errores
- [Repintado de Word para Mac](word-mac-repintado.md) — las imágenes no se pintan en arranque en frío; preguntar siempre si Word ya estaba abierto
- [Dónde se guarda el documento convertido](doc-output-location.md) — junto al original, `*_svg` / `*_code`, y por qué hace falta la File System Access API
- [Cómo probar](como-probar-sin-tests.md) — Vitest + jsdom para documentos y metadatos, Chrome headless + vite para MathJax
- [Pegar desde el portapapeles](portapapeles-pegado.md) — por qué hay dos botones de copiar y cómo lee el tamaño Word, Pages y LibreOffice
- [Ideas para el futuro](ideas-futuras.md) — importar ecuaciones nativas de Word, visor del documento para elegir la ecuación, mejoras pendientes
- [Editar ecuaciones dentro de un documento](doc-edicion.md) — guardar sobre el original, identificación por posición, imágenes compartidas, Word abierto, visor del documento
- [Plan de la versión estable 1.0](version-estable.md) — qué entra en la 1.0 y qué queda para después
- [Presentaciones (.pptx y .odp)](presentaciones.md) — visor propio y ecuación nueva centrada donde se pulse; decisiones del usuario
