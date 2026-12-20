// The Paper map as data (pure): what the notebooks make, where the paper uses it, what each
// section cites, and the notes around it, laid out in columns from notebooks to notes.
import type { BibEntry, FigureEntry, OutlineItem, Use, ValueEntry } from "./texindex";

export type NodeKind = "notebook" | "figure" | "value" | "section" | "cite" | "note";

/** Where a click on a node goes: a line of a file, or the cell of a notebook that makes it. */
export type Target =
  | { file: string; line: number }
  | { notebook: string; figure?: string; value?: string };

export interface MapNode {
  id: string;
  kind: NodeKind;
  label: string;
  /** A second, quieter line: a value as printed, a citation's title, a note's folder. */
  detail?: string;
  /** stale: the notebook changed since it ran; unused: nothing in the paper uses it;
   *  missing: the paper uses it but it doesn't exist. */
  flag?: "stale" | "unused" | "missing";
  go: Target;
  /** Column (left to right) and row in it, set by the layout. */
  col: number;
  row: number;
}

export interface MapEdge { from: string; to: string; }

export interface PaperGraph {
  nodes: MapNode[];
  edges: MapEdge[];
  /** The kinds each shown column holds, left to right (empty columns left out). */
  columns: NodeKind[][];
}

export interface GraphInput {
  figures: FigureEntry[];
  values: ValueEntry[];
  bib: BibEntry[];
  /** The paper in reading order (paperOutline), with the \input lines. */
  outline: (OutlineItem & { file: string })[];
  mainFile: string;
  /** The uses in each .tex file. */
  uses: Map<string, Use[]>;
  notes: { file: string; links: { target: string; line: number }[]; cites: { key: string; line: number }[] }[];
  /** The note a [[link]] means, if it exists. */
  findNote: (name: string) => string | undefined;
}

const COLUMNS: NodeKind[][] = [["notebook"], ["figure", "value"], ["section"], ["cite"], ["note"]];

const baseName = (rel: string) => rel.slice(rel.lastIndexOf("/") + 1);

export function buildGraph(input: GraphInput): PaperGraph {
  const nodes = new Map<string, MapNode>();
  const edges = new Map<string, MapEdge>();
  const add = (node: Omit<MapNode, "col" | "row">) => {
    if (!nodes.has(node.id)) nodes.set(node.id, { ...node, col: 0, row: 0 });
    return nodes.get(node.id)!;
  };
  const link = (from: string, to: string) => {
    if (nodes.has(from) && nodes.has(to) && from !== to) edges.set(`${from}>${to}`, { from, to });
  };

  // Sections: the top level of headings the paper has (chapters in a thesis, else sections).
  const headings = input.outline.filter((e) => e.kind === "heading");
  const levels = headings.map((h) => h.level).filter((l) => l > 0);
  const level = levels.length ? Math.min(...levels) : 0;
  const inPaper = new Set([input.mainFile, ...input.outline.map((e) => e.file)]);
  const before = new Map<string, string>(); // file -> section in effect where it is \input
  const starts = new Map<string, { line: number; id: string }[]>(); // file -> its sections
  let section: string | null = null;
  let number = 0;
  for (const entry of input.outline) {
    if (entry.kind === "input") {
      inPaper.add(entry.title);
      if (section) before.set(entry.title, section);
    } else if (entry.kind === "heading" && entry.level === level) {
      section = `section:${entry.file}:${entry.line}`;
      add({ id: section, kind: "section", label: `${++number} ${entry.title}`, go: { file: entry.file, line: entry.line } });
      starts.set(entry.file, [...(starts.get(entry.file) ?? []), { line: entry.line, id: section }]);
    }
  }
  const sectionAt = (file: string, line: number): string => {
    const here = (starts.get(file) ?? []).filter((s) => s.line <= line);
    const found = here.length ? here[here.length - 1].id : before.get(file);
    if (found) return found;
    // before the first section: the title, abstract and anything else up front
    return add({ id: "section:front", kind: "section", label: "Front matter", go: { file, line } }).id;
  };

  // What the notebooks make.
  for (const fig of input.figures) {
    add({ id: `notebook:${fig.notebook}`, kind: "notebook", label: baseName(fig.notebook), go: { file: fig.notebook, line: 1 } });
    add({ id: `figure:${fig.id}`, kind: "figure", label: fig.id, detail: "figure", flag: fig.stale ? "stale" : undefined, go: { notebook: fig.notebook, figure: fig.id } });
    link(`notebook:${fig.notebook}`, `figure:${fig.id}`);
  }
  for (const value of input.values) {
    add({ id: `notebook:${value.notebook}`, kind: "notebook", label: baseName(value.notebook), go: { file: value.notebook, line: 1 } });
    add({ id: `value:${value.name}`, kind: "value", label: value.name, detail: value.value ?? undefined, flag: value.stale ? "stale" : undefined, go: { notebook: value.notebook, value: value.name } });
    link(`notebook:${value.notebook}`, `value:${value.name}`);
  }
  for (const notebook of [...nodes.values()].filter((n) => n.kind === "notebook")) {
    const made = [...edges.values()].filter((e) => e.from === notebook.id).map((e) => nodes.get(e.to)!);
    if (made.some((n) => n.flag === "stale")) notebook.flag = "stale";
  }

  // The bibliography.
  for (const entry of input.bib) add({ id: `cite:${entry.key}`, kind: "cite", label: entry.key, detail: entry.title || undefined, go: { file: entry.file, line: entry.line } });

  // Where the paper uses them, section by section.
  const usedInPaper = new Set<string>();
  for (const [file, uses] of input.uses) {
    if (!inPaper.has(file)) continue;
    for (const use of uses) {
      const kind = use.kind === "figure" ? "figure" : use.kind === "value" ? "value" : use.kind === "cite" ? "cite" : null;
      if (!kind) continue;
      const id = `${kind}:${use.name}`;
      if (!nodes.has(id)) {
        if (kind === "figure") continue; // a figures/ file no notebook makes: just an image
        add({ id, kind, label: use.name, flag: "missing", go: { file, line: use.line } });
      }
      const at = sectionAt(file, use.line);
      usedInPaper.add(id);
      if (kind === "cite") link(at, id);
      else link(id, at);
    }
  }
  for (const node of nodes.values()) {
    if ((node.kind === "figure" || node.kind === "value" || node.kind === "cite") && !usedInPaper.has(node.id) && !node.flag) node.flag = "unused";
  }

  // Notes: the ones that link to something on the map, or to each other.
  const noteIds = new Map<string, string>();
  for (const note of input.notes) noteIds.set(note.file, `note:${note.file}`);
  for (const note of input.notes) {
    const targets = note.links.map((l) => input.findNote(l.target)).filter((t): t is string => !!t && noteIds.has(t));
    const cites = note.cites.filter((c) => nodes.has(`cite:${c.key}`));
    const linkedFrom = input.notes.some((other) => other.links.some((l) => input.findNote(l.target) === note.file));
    if (!targets.length && !cites.length && !linkedFrom) continue;
    const folder = note.file.includes("/") ? note.file.slice(0, note.file.lastIndexOf("/")) : undefined;
    add({ id: noteIds.get(note.file)!, kind: "note", label: baseName(note.file).replace(/\.md$/i, ""), detail: folder, go: { file: note.file, line: 1 } });
  }
  for (const note of input.notes) {
    const id = noteIds.get(note.file)!;
    for (const l of note.links) {
      const target = input.findNote(l.target);
      if (target) link(id, noteIds.get(target)!);
    }
    for (const c of note.cites) link(id, `cite:${c.key}`);
  }

  return layout([...nodes.values()], [...edges.values()]);
}

/** Columns left to right; sections keep reading order, everything else sits near what it is
 *  linked to (the mean row of its neighbours), so few lines cross. Deterministic: the map
 *  doesn't move about between saves. */
export function layout(nodes: MapNode[], edges: MapEdge[]): PaperGraph {
  const columns = COLUMNS.filter((kinds) => nodes.some((n) => kinds.includes(n.kind)));
  const colOf = (kind: NodeKind) => columns.findIndex((kinds) => kinds.includes(kind));
  for (const n of nodes) n.col = colOf(n.kind);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const neighbours = new Map<string, MapNode[]>();
  for (const e of edges) {
    neighbours.set(e.from, [...(neighbours.get(e.from) ?? []), byId.get(e.to)!]);
    neighbours.set(e.to, [...(neighbours.get(e.to) ?? []), byId.get(e.from)!]);
  }
  const placed = new Set<number>();
  const place = (col: number, key: (n: MapNode) => number) => {
    const here = nodes.filter((n) => n.col === col);
    const keyed = here.map((n) => ({ n, k: key(n) }));
    keyed.sort((a, b) => a.k - b.k || a.n.kind.localeCompare(b.n.kind) || a.n.label.localeCompare(b.n.label));
    keyed.forEach(({ n }, row) => (n.row = row));
    placed.add(col);
  };
  // the mean row of neighbours already placed; nodes with none go last
  const mean = (n: MapNode, cols: number[]) => {
    const rows = (neighbours.get(n.id) ?? []).filter((m) => cols.includes(m.col) && placed.has(m.col)).map((m) => m.row);
    return rows.length ? rows.reduce((a, b) => a + b, 0) / rows.length : Infinity;
  };
  const sections = colOf("section");
  const order = new Map(nodes.filter((n) => n.kind === "section").map((n, i) => [n.id, i]));
  if (sections >= 0) place(sections, (n) => (n.id === "section:front" ? -1 : order.get(n.id)!));
  const outputs = colOf("figure");
  const notebooks = colOf("notebook");
  const cites = colOf("cite");
  const notes = colOf("note");
  if (outputs >= 0) place(outputs, (n) => mean(n, [sections]));
  if (notebooks >= 0) place(notebooks, (n) => mean(n, [outputs]));
  // a second pass, so a notebook's outputs sit together
  if (outputs >= 0) place(outputs, (n) => {
    const own = mean(n, [sections]);
    return own === Infinity ? 1e6 + mean(n, [notebooks]) : own + mean(n, [notebooks]) / 1e3;
  });
  if (cites >= 0) place(cites, (n) => mean(n, [sections]));
  if (notes >= 0) place(notes, (n) => mean(n, [cites, notes]));
  return { nodes, edges, columns };
}

/** Everything a node leads to and comes from, following edges in each direction from it; the
 *  walk stops at a section, so hovering one figure doesn't light up the whole paper. */
export function chainOf(graph: PaperGraph, id: string): Set<string> {
  const seen = new Set([id]);
  const walk = (from: string, forward: boolean) => {
    for (const e of graph.edges) {
      const [a, b] = forward ? [e.from, e.to] : [e.to, e.from];
      if (a !== from || seen.has(b)) continue;
      seen.add(b);
      if (!b.startsWith("section:")) walk(b, forward);
    }
  };
  walk(id, true);
  walk(id, false);
  return seen;
}
