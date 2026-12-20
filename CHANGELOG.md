# Changelog

Each version's notes become its release notes on GitHub. Every version has the date it was released.

## 1.4.0 (2026-12-20)

- Paper map (View > Panels > Show Paper Map): the notebooks, the figures and values they make,
  the sections that use them, the citations and the notes, in columns beside the editor. Out of
  date, unused and missing things are marked; hovering shows a figure's notebook and section,
  and a click opens the cell, section, entry or note.
- Write notebooks in Neovim with [folio.nvim](https://github.com/GeorgeKiritsis/folio.nvim):
  saving a notebook there runs it with Scribe, and an open Scribe refreshes its figures and
  values and compiles (with Compile on Save).
- `scribe --run-notebook <file> --project <dir>` runs a notebook without a window, for any
  editor or script.
- A notebook run inside Scribe and one started from outside no longer share a runner file.

## 1.3.1 (2026-12-01)

- macOS has a download again: 1.2.3 and 1.3.0 were released without one, because GitHub had no
  Mac free to build them. Macs on 1.2.2 are offered this update.
- Use a project from Claude Desktop or Claude Code (MCP): Settings > Claude copies what to add.
  Claude can read the project, compile it, run its notebooks and, if you allow it, edit its
  files; edits keep the old text in History.
- A file open in Scribe reloads when another program changes it on disk (git, a script, Claude),
  keeping the cursor; with unsaved edits, Scribe asks which version to keep.

## 1.3.0 (2026-11-30)

- Python language server (BasedPyright, Pyright or python-lsp-server): completion, hover cards,
  signature help, go to definition (F12 or ⌘-click), find references (Shift+F12), rename (F2) and
  problems as you type, in .py files and in notebook cells. Problems join the Problems tab; the
  server's output has its own Python tab in the log. Settings > Python picks the server, and
  Install BasedPyright sets one up with nothing but Python.
- Choose the LaTeX engine per project: Tectonic, pdfLaTeX, XeLaTeX or LuaLaTeX (Settings > Build).
  Without latexmk, Scribe runs BibTeX or Biber and the extra passes itself.
- Each project runs its own Python: its .venv, venv or env when it has one, or the one chosen in
  Settings > Python. The kernel, notebook runs, Run File and the language server use the same
  one, the log says which, and a missing module comes with the pip command for that Python.
- Clearer errors: missing engines, Python, git and network failures say what happened and what to
  do; a kernel that dies says why, and the next run starts a new one.
- Windows and Linux: new papers and the welcome page say Ctrl+Enter, and Ctrl+Enter compiles with
  the terminal focused too.
- Starting Scribe can no longer hang on a shell profile that prints a lot or leaves a job running.

## 1.2.3 (2026-11-02)

- Linux AppImage: notebooks, the terminal, git and LaTeX use your system's libraries again, so
  packages with compiled parts (matplotlib, Pillow, NumPy) import as they do in your own shell,
  and Install LaTeX can download.
- The welcome screen says "On this computer" instead of "On this Mac".

## 1.2.2 (2026-11-01)

- The compile shortcut works with the cursor in the editor again, instead of adding a blank line.
- On Windows and Linux, shortcuts are shown as Ctrl+… instead of with the Mac's symbols, and the
  title bar no longer leaves room for window buttons that aren't there.
- Linux AppImage: notebooks run with your own Python again, instead of stopping at
  "No module named 'encodings'".
- After an update, Scribe shows what changed. Help > What's New shows it again.

## 1.2.1 (2026-10-29)

- macOS: the app is signed as a whole, so a downloaded copy can be opened with Open Anyway in
  System Settings > Privacy & Security instead of being reported as damaged.
- The welcome screen and About show the right version.

## 1.2.0 (2026-10-29)

- Track changes and comments, kept in the source with the `changes` package: typing and deleting
  are marked as you go, comments sit in the margin of the PDF, and the Review panel accepts or
  rejects each one.
- Shorter menus, with Insert, Review and Notes menus of their own.

## 1.1.0 (2026-10-29)

The first release.

- An assistant with the model of your choice (Claude, GPT, Gemini, any OpenAI-compatible
  service, or Ollama on this computer): a chat that knows the paper, edits to the selection
  reviewed word by word, fixes for compile errors, and suggestions as you type. Keys stay in the
  system keychain.
- A LaTeX editor that knows the paper: completion for labels, citations, figures and notebook
  values; hover cards for `\ref`, `\cite` and `\nbval`; writing checks with fixes; snippets; a
  visual equation editor; tables edited as a grid.
- Python notebooks (`# %%` files and `.ipynb`) whose figures and numbers go straight into the
  paper, rerun when they change.
- Compiles on your machine with Tectonic or TeX Live, as you type if you like; errors explained
  in plain words; SyncTeX both ways.
- TikZ previewed as you type, with points, nodes and shapes drawn and moved on a grid.
- Compare the paper with an earlier version (latexdiff), and a letter to answer the reviewers.
- References from a DOI, an arXiv ID or Zotero; a check before submitting; an export for arXiv.
- Notes with maths, a PDF reader with highlights, revision cards.
- Themes, your own themes, editor fonts, PDFs in the dark, a focus mode.
