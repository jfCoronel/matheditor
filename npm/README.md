# MathEditor — command line and MCP server

Editable equations in **Word (.docx)** and **LibreOffice Writer (.odt)** documents, from
LaTeX or AsciiMath, without a browser. Every equation becomes a vector image (SVG, with a
PNG fallback for Word) that carries its source code inside, so it can still be edited
later — with these tools or in the [MathEditor web app](https://matheditor.jfcoronel.org).

Built for people and for **AI assistants**: with `--json` every result is machine
readable, and each formula that fails comes back with MathJax's real error message. The
same commands are available as an **MCP server** for Claude Code, Claude Desktop and any
other MCP client.

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24825163.svg)](https://doi.org/10.5281/zenodo.24825163)

## Command line

```sh
npx @jfcoronel/matheditor convert notes.docx       # $$…$$ → numbered images: notes_svg.docx
npx @jfcoronel/matheditor list notes_svg.docx      # position, name and code of each equation
npx @jfcoronel/matheditor set notes_svg.docx --eq 3 --latex '\int_0^1 f(x)\,dx'
npx @jfcoronel/matheditor revert notes_svg.docx    # images → $$…$$: notes_code.docx
npx @jfcoronel/matheditor render --latex 'E=mc^2' -o eq.svg   # or .png; without -o, just validates
npx @jfcoronel/matheditor --help
```

`list` and `set` also work on PowerPoint and Impress presentations (`.pptx`, `.odp`).

Or install it once: `npm install -g @jfcoronel/matheditor`, then use `matheditor …`.

In the document, write each formula as `$$…$$` (LaTeX) or `$$$…$$$` (AsciiMath). With no
text before it in its paragraph it becomes a display equation (its number may follow,
e.g. `(3)`); inside running text it stays inline.

Exit codes: `0` ok, `1` usage or file error, `2` some formula could not be typeset (the
document is still written, with that formula left as text and a comment with the error).

## MCP server

Tools: `convert_document`, `list_equations`, `set_equation`, `revert_document` and
`render_equation` (which also returns the image so the assistant can see it). The server
ships its own usage instructions for the model.

**Claude Code**

```sh
claude mcp add matheditor -- npx -y @jfcoronel/matheditor mcp
```

**Claude Desktop** (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "matheditor": {
      "command": "npx",
      "args": ["-y", "@jfcoronel/matheditor", "mcp"]
    }
  }
}
```

Messages are in English or Spanish: set `MATHEDITOR_LANG=es` (or `--lang es` on the
command line). Use absolute paths for documents.

## Fonts

The default MathJax font (New Computer Modern) is included. The other ten (`stix2`,
`termes`, `pagella`, `fira`, …) weigh 9–20 MB each and are optional: install the one you
want next to the package, then use `--font stix2`:

```sh
npm install -g @mathjax/mathjax-stix2-font                 # with a global install
npx -p @jfcoronel/matheditor -p @mathjax/mathjax-stix2-font matheditor render --latex 'x' --font stix2
```

## License

MIT © Juan Francisco Coronel Toro. Source code, web app and documentation (in Spanish):
<https://github.com/jfCoronel/matheditor>.
