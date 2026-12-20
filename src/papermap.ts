// Paper map, in the side pane: the notebooks, the figures and values they make, the sections of
// the paper that use them, what each section cites, and the notes around it, in columns. Stale,
// unused and missing things are marked; hovering a node lights up its chain; clicking opens the
// cell, section, entry or note. It redraws whenever the project index does.
import { invoke } from "@tauri-apps/api/core";
import { current, mainFile, root } from "./core";
import { runNotebook } from "./build";
import { COMMAND_ICONS, ICONS } from "./icons";
import { findNote, NOTE, noteLinks } from "./notes";
import { nbCells, revealCell } from "./notebook";
import { paperOutline } from "./outline";
import { openFile, revealLine } from "./project";
import { buildGraph, chainOf, MapNode, NodeKind, PaperGraph, Target } from "./papergraph";
import { showInSide } from "./split";
import { index, indexListeners, refreshIndex, scanUses, Use, VALUES_TEX } from "./texindex";

// Columns share the pane's width, between these; a narrower pane scrolls sideways.
const COL_MIN = 112;
const COL_MAX = 176;
const GAP = 32;
const ARCS = 32; // room right of the last column for links between notes
let COL_W = COL_MAX;
const ROW = 32;
const NODE_H = 26;
const HEAD = 36;
const PAD = 16;

const KIND_ICON: Record<NodeKind, string> = {
  notebook: ICONS.notebook, figure: ICONS.figure, value: ICONS.table, section: ICONS.page, cite: ICONS.read, note: ICONS.pencil,
};
const COLUMN_TITLE: Record<string, string> = {
  notebook: "Notebooks", figure: "Figures and values", section: "Sections", cite: "Citations", note: "Notes",
};
const FLAG_TEXT = {
  stale: "The notebook changed since this was made. Run the notebooks again.",
  unused: "Nothing in the paper uses this.",
  missing: "The paper uses this, but nothing defines it.",
};

let pane: { box: HTMLElement; bar: HTMLElement; stage: HTMLElement } | null = null;
let job = 0;
let lastGraph: PaperGraph | null = null;
let drawnWidth = 0;

const shown = () => !!pane?.box.isConnected;

export async function showPaperMap() {
  if (!root) return;
  pane = buildPane();
  await showInSide("Paper map", pane.box, COMMAND_ICONS["view.paperMap"]);
  await refreshIndex().catch(() => {});
  draw();
}

indexListeners.push(() => {
  if (shown()) draw();
});

function buildPane() {
  const box = document.createElement("div");
  box.className = "map-pane";
  const bar = document.createElement("div");
  bar.className = "map-bar";
  const stage = document.createElement("div");
  stage.className = "map-stage";
  box.append(bar, stage);
  // the side pane is dragged wider or narrower: the columns follow
  new ResizeObserver(() => {
    if (!lastGraph || Math.abs(stage.clientWidth - drawnWidth) < 8) return;
    stage.replaceChildren(lastGraph.nodes.length ? sheet(lastGraph) : empty());
  }).observe(stage);
  return { box, bar, stage };
}

async function gather(): Promise<PaperGraph> {
  const read = (rel: string) => invoke<string>("read_file", { root, rel }).catch(() => "");
  const outline = await paperOutline();
  const files = await invoke<string[]>("list_files", { root }).catch(() => [] as string[]);
  const texFiles = files.filter((f) => f.endsWith(".tex") && f !== VALUES_TEX && !f.startsWith("build/"));
  const uses = new Map<string, Use[]>();
  await Promise.all(texFiles.map(async (f) => uses.set(f, scanUses(await read(f)))));
  const noteFiles = files.filter((f) => NOTE.test(f));
  const notes = await Promise.all(noteFiles.map(async (file) => ({ file, ...noteLinks(await read(file)) })));
  return buildGraph({
    figures: index.figures, values: index.values, bib: index.bib, outline, mainFile, uses, notes,
    findNote: (name) => findNote(name, noteFiles),
  });
}

async function draw() {
  if (!pane) return;
  const mine = ++job;
  const graph = await gather();
  if (mine !== job || !pane) return;
  lastGraph = graph;
  drawBar(pane.bar, graph);
  pane.stage.replaceChildren(graph.nodes.length ? sheet(graph) : empty());
}

function empty(): HTMLElement {
  const p = document.createElement("p");
  p.className = "map-empty";
  p.textContent = mainFile
    ? "Nothing to map yet. Sections, citations, notebook figures and values show here as the paper uses them."
    : "Open a project with a paper to map it.";
  return p;
}

function drawBar(bar: HTMLElement, graph: PaperGraph) {
  const count = (flag: MapNode["flag"], kinds: NodeKind[]) => graph.nodes.filter((n) => n.flag === flag && kinds.includes(n.kind)).length;
  const stale = count("stale", ["figure", "value"]);
  const unused = count("unused", ["figure", "value"]);
  const uncited = count("unused", ["cite"]);
  const missing = count("missing", ["figure", "value", "cite"]);
  const parts: [number, string, string][] = [
    [stale, `${stale} out of date`, "stale"],
    [missing, `${missing} missing`, "missing"],
    [unused, `${unused} not in the paper`, "unused"],
    [uncited, `${uncited} never cited`, "unused"],
  ];
  const summary = document.createElement("span");
  summary.className = "map-summary";
  const shownParts = parts.filter(([n]) => n > 0);
  if (!shownParts.length) {
    summary.textContent = graph.nodes.length ? "Everything the paper uses is up to date" : "";
  } else {
    shownParts.forEach(([, text, flag], i) => {
      if (i) summary.append(" · ");
      const s = document.createElement("span");
      s.className = `map-count ${flag}`;
      s.textContent = text;
      summary.append(s);
    });
  }
  bar.replaceChildren(summary);
  if (stale) {
    const run = document.createElement("button");
    run.className = "map-run";
    run.innerHTML = ICONS.rerun;
    run.append("Run notebooks");
    run.onclick = () => runNotebook();
    bar.append(run);
  }
}

const nodeX = (n: MapNode) => PAD + n.col * (COL_W + GAP);
const nodeY = (n: MapNode) => HEAD + PAD + n.row * ROW;

function sheet(graph: PaperGraph): HTMLElement {
  const cols = graph.columns.length;
  drawnWidth = pane?.stage.clientWidth ?? 0;
  const room = drawnWidth - PAD * 2 - (cols - 1) * GAP - ARCS;
  COL_W = Math.round(Math.min(COL_MAX, Math.max(COL_MIN, room / cols)));
  const rows = Math.max(...graph.nodes.map((n) => n.row + 1), 1);
  const width = PAD * 2 + cols * COL_W + (cols - 1) * GAP + ARCS;
  const height = HEAD + PAD * 2 + rows * ROW;
  const box = document.createElement("div");
  box.className = "map-sheet";
  box.style.width = `${width}px`;
  box.style.height = `${height}px`;

  const heads = document.createElement("div");
  heads.className = "map-heads";
  heads.style.width = `${width}px`;
  graph.columns.forEach((kinds, col) => {
    const h = document.createElement("div");
    h.className = "map-head";
    h.style.left = `${PAD + col * (COL_W + GAP)}px`;
    h.style.width = `${COL_W}px`;
    h.textContent = COLUMN_TITLE[kinds[0]];
    heads.appendChild(h);
  });

  const SVG = "http://www.w3.org/2000/svg";
  const edges = document.createElementNS(SVG, "svg");
  edges.setAttribute("class", "map-edges");
  edges.setAttribute("width", String(width));
  edges.setAttribute("height", String(height));
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const paths = graph.edges.map((e) => {
    const a = byId.get(e.from)!;
    const b = byId.get(e.to)!;
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", curve(a, b));
    path.dataset.from = e.from;
    path.dataset.to = e.to;
    edges.appendChild(path);
    return path;
  });

  const buttons = new Map<string, HTMLButtonElement>();
  const ordered = [...graph.nodes].sort((a, b) => a.col - b.col || a.row - b.row);
  for (const n of ordered) {
    const b = nodeButton(n);
    buttons.set(n.id, b);
    const trace = () => {
      const chain = chainOf(graph, n.id);
      box.classList.add("tracing");
      for (const [id, el] of buttons) el.classList.toggle("on", chain.has(id));
      for (const p of paths) p.classList.toggle("on", chain.has(p.dataset.from!) && chain.has(p.dataset.to!));
    };
    const untrace = () => box.classList.remove("tracing");
    b.addEventListener("pointerenter", trace);
    b.addEventListener("pointerleave", untrace);
    b.addEventListener("focus", trace);
    b.addEventListener("blur", untrace);
  }
  box.append(edges, heads, ...buttons.values());
  return box;
}

/** A curve from the right side of the left node to the left side of the right one; two notes in
 *  the same column are joined by an arc out to their right. */
function curve(a: MapNode, b: MapNode): string {
  const ya = nodeY(a) + NODE_H / 2;
  const yb = nodeY(b) + NODE_H / 2;
  if (a.col === b.col) {
    const x = nodeX(a) + COL_W;
    const out = 14 + Math.min(Math.abs(a.row - b.row), 6) * 3;
    return `M${x},${ya} C${x + out},${ya} ${x + out},${yb} ${x},${yb}`;
  }
  const [l, r, yl, yr] = a.col < b.col ? [a, b, ya, yb] : [b, a, yb, ya];
  const x1 = nodeX(l) + COL_W;
  const x2 = nodeX(r);
  const mid = (x2 - x1) / 2;
  return `M${x1},${yl} C${x1 + mid},${yl} ${x2 - mid},${yr} ${x2},${yr}`;
}

function nodeButton(n: MapNode): HTMLButtonElement {
  const b = document.createElement("button");
  b.className = `map-node ${n.kind}${n.flag ? ` ${n.flag}` : ""}`;
  b.style.left = `${nodeX(n)}px`;
  b.style.top = `${nodeY(n)}px`;
  b.style.width = `${COL_W}px`;
  b.innerHTML = KIND_ICON[n.kind];
  const label = document.createElement("span");
  label.className = "map-label";
  label.textContent = n.label;
  b.appendChild(label);
  if (n.flag === "stale" || n.flag === "missing") {
    // the word where there is room for it next to the name, else a dot (the tooltip says why)
    const tag = document.createElement("span");
    const word = COL_W >= 150;
    tag.className = `map-tag ${n.flag}${word ? "" : " dot"}`;
    tag.textContent = word ? n.flag : "";
    b.appendChild(tag);
  }
  b.title = [n.label, n.detail, n.flag ? FLAG_TEXT[n.flag] : null].filter(Boolean).join("\n");
  b.onclick = () => go(n.go);
  return b;
}

async function go(target: Target) {
  if ("file" in target) {
    if (target.line <= 1 && /\.(py|ipynb)$/.test(target.file)) return openFile(target.file);
    return revealLine(target.file, target.line);
  }
  if (current !== target.notebook) await openFile(target.notebook);
  const cell = nbCells.findIndex((c) => (target.figure ? c.figure_id === target.figure : valueIn(c.source, target.value!)));
  if (cell < 0) return;
  const lines = nbCells[cell].source.split("\n");
  const line = target.value ? lines.findIndex((l) => valueIn(l, target.value!)) + 1 : 1;
  await revealCell(target.notebook, cell, Math.max(line, 1));
}

const valueIn = (text: string, name: string) =>
  new RegExp(`(^|[^\\w.])nb(val|table|math)\\(\\s*["']${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`).test(text);
