import { Extension, Node, mergeAttributes, type Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

import { tt } from "@/suite/i18n";
/* ---------- Campos de encabezado y pie ---------- */

export interface PageChrome {
  /** Texto del encabezado y del pie. «|» separa izquierda | centro | derecha. */
  header: string;
  footer: string;
  /** La primera página no lleva encabezado ni pie (portadas). */
  differentFirst: boolean;
}

export const FIELDS = [
  { token: "{página}", label: tt("Número de página") },
  { token: "{páginas}", label: tt("Total de páginas") },
  { token: "{título}", label: tt("Título del documento") },
  { token: "{fecha}", label: tt("Fecha") },
] as const;

export function fillFields(text: string, ctx: { page: number; pages: number; title: string; date?: Date }): string {
  const date = (ctx.date ?? new Date()).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
  return text.replace(/\{página\}/g, String(ctx.page)).replace(/\{páginas\}/g, String(ctx.pages)).replace(/\{título\}/g, ctx.title).replace(/\{fecha\}/g, date);
}

/** «a | b | c» → tres huecos (izquierda, centro, derecha). Un solo texto va centrado; dos, a los lados. */
export function splitChrome(text: string): [string, string, string] {
  const parts = text.split("|").map((s) => s.trim());
  if (parts.length === 1) return ["", parts[0] ?? "", ""];
  if (parts.length === 2) return [parts[0] ?? "", "", parts[1] ?? ""];
  return [parts[0] ?? "", parts[1] ?? "", parts.slice(2).join(" | ")];
}

/* ---------- Nodos: salto de página, índice y nota al pie ---------- */

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    folioPage: {
      setPageBreak: () => ReturnType;
      insertTableOfContents: () => ReturnType;
      insertFootnote: (text: string) => ReturnType;
    };
  }
}

export const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML: () => [{ tag: "div[data-page-break]" }, { tag: "hr[data-page-break]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-page-break": "", class: "folio-page-break" })],
  addCommands() {
    return {
      setPageBreak: () => ({ chain }) => chain().insertContent([{ type: "pageBreak" }, { type: "paragraph" }]).run(),
      insertTableOfContents: () => ({ chain }) => chain().insertContent([{ type: "tableOfContents" }, { type: "paragraph" }]).run(),
      insertFootnote: (text: string) => ({ chain }) => chain().insertContent({ type: "footnote", attrs: { text } }).run(),
    };
  },
  addKeyboardShortcuts() {
    return { "Mod-Enter": () => this.editor.commands.setPageBreak() };
  },
});

export interface TocEntry { level: number; text: string; pos: number }
export function tocEntries(doc: PMNode): TocEntry[] {
  const out: TocEntry[] = [];
  doc.forEach((n, pos) => { if (n.type.name === "heading" && n.textContent.trim()) out.push({ level: Number(n.attrs.level) || 1, text: n.textContent.trim(), pos }); });
  return out;
}

/** Índice automático: lista los títulos del documento con su página. Se actualiza solo. */
export const TableOfContents = Node.create({
  name: "tableOfContents",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML: () => [{ tag: "div[data-toc]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-toc": "", class: "folio-toc" })],
  addNodeView() {
    return ({ editor }) => {
      const dom = document.createElement("div");
      dom.className = "folio-toc";
      dom.contentEditable = "false";
      dom.setAttribute("data-toc", "");
      const render = () => {
        const pages = (editor.storage as unknown as { folioPagination?: PaginationStorage }).folioPagination?.blockPage;
        const entries = tocEntries(editor.state.doc);
        dom.replaceChildren();
        const h = document.createElement("div");
        h.className = "folio-toc-title"; h.textContent = "Índice";
        dom.append(h);
        if (!entries.length) {
          const p = document.createElement("div"); p.className = "folio-toc-empty"; p.textContent = "Añade títulos (Título 1, 2 o 3) y aparecerán aquí.";
          dom.append(p);
        }
        for (const e of entries) {
          const row = document.createElement("button");
          row.type = "button";
          row.className = `folio-toc-row lvl-${e.level}`;
          const t = document.createElement("span"); t.textContent = e.text;
          const dots = document.createElement("span"); dots.className = "folio-toc-dots";
          const n = document.createElement("span"); n.textContent = String(pages?.get(e.pos) ?? "");
          row.append(t, dots, n);
          row.onmousedown = (ev) => ev.preventDefault();
          row.onclick = () => editor.chain().focus().setTextSelection(e.pos + 1).scrollIntoView().run();
          dom.append(row);
        }
      };
      render();
      const onPages = () => render();
      editor.view.dom.addEventListener("folio-pages", onPages);
      return {
        dom,
        update: (node) => node.type.name === "tableOfContents",
        ignoreMutation: () => true,
        stopEvent: (ev) => ev.type === "mousedown" || ev.type === "click",
        destroy: () => editor.view.dom.removeEventListener("folio-pages", onPages),
      };
    };
  },
});

/** Nota al pie: marca numerada en el texto; el contenido se muestra al pie de su página. */
export const Footnote = Node.create({
  name: "footnote",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({ text: { default: "", parseHTML: (el) => el.getAttribute("data-footnote") ?? "", renderHTML: (a) => ({ "data-footnote": a.text as string }) } }),
  parseHTML: () => [{ tag: "sup[data-footnote]" }],
  renderHTML: ({ node, HTMLAttributes }) => ["sup", mergeAttributes(HTMLAttributes, { class: "folio-fn", title: node.attrs.text as string })],
});

/* ---------- Paginación ---------- */

export interface PageGeometry { width: number; height: number; padX: number; padY: number }
export interface PaginationStorage {
  geometry: PageGeometry | null;
  chrome: PageChrome;
  title: string;
  pages: number;
  blockPage: Map<number, number>;
  styleKey?: string;
  refresh?: () => void;
}

const key = new PluginKey<DecorationSet>("folioPagination");
export const PAGE_GAP = 28;
const NOTE_LINE = 15;
const NOTE_SEP = 18;

/** Altura aproximada de una nota al pie (a 9 pt, unas 0,52 letras por píxel de ancho). */
const noteHeight = (text: string, width: number) => Math.max(1, Math.ceil((text.length + 4) / Math.max(20, width / 5.6))) * NOTE_LINE;

interface Measured { pos: number; top: number; height: number; bottom: number; forced: boolean; notes: string[]; keepNext?: boolean }

interface Layout { breaks: { pos: number; fill: number; pull: number; notes: { n: number; text: string }[] }[]; startPull: number; endFill: number; endNotes: { n: number; text: string }[]; pages: number; blockPage: Map<number, number> }

/** Reparte los bloques en páginas. Puro: recibe las medidas y devuelve dónde cortar y cuánto rellenar. */
export function layoutPages(blocks: Measured[], contentH: number, noteWidth: number): Layout {
  const breaks: Layout["breaks"] = [];
  const blockPage = new Map<number, number>();
  let y = 0; let pendingMb = 0; let first = true; let page = 1;
  let notes: { n: number; text: string }[] = [];
  let notesH = 0; let counter = 0;
  // Estado antes del último bloque colocado: un título no se queda solo al pie, pasa con lo que le sigue.
  let prev: { pos: number; y: number; pendingMb: number; notes: typeof notes; notesH: number; keepNext: boolean; single: boolean } | null = null;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]!;
    const mine = b.notes.map((text, k) => ({ n: counter + 1 + k, text }));
    const mineH = mine.reduce((s, x) => s + noteHeight(x.text, noteWidth), 0);
    const top = first ? 0 : Math.max(pendingMb, b.top);
    const bottom = y + top + b.height;
    const needNotes = notesH + mineH + (notes.length || mine.length ? NOTE_SEP : 0);
    // El margen inferior del bloque también ocupa sitio: el hueco de página va justo después.
    if (!first && (b.forced || bottom + b.bottom + needNotes > contentH)) {
      let at = b.pos;
      if (!b.forced && prev?.keepNext && !prev.single) {
        // Retrocede: el título pasa a la página siguiente junto con este bloque.
        at = prev.pos; y = prev.y; pendingMb = prev.pendingMb; notes = prev.notes; notesH = prev.notesH; i -= 2;
        counter -= blocks[i + 1]!.notes.length;
      }
      // Las notas se dibujan dentro del relleno (abajo), así que no se descuentan de él.
      breaks.push({ pos: at, fill: Math.max(0, Math.floor(contentH - (y + pendingMb)) - 1), pull: blocks.find((x) => x.pos === at)?.top ?? 0, notes });
      page += 1; notes = []; notesH = 0; first = true;
      y = 0; pendingMb = 0; prev = null;
      if (at !== b.pos) continue;
    }
    counter += mine.length;
    if (b.forced) { blockPage.set(b.pos, page); continue; } // el salto manual no ocupa sitio
    prev = { pos: b.pos, y, pendingMb, notes, notesH, keepNext: !!b.keepNext, single: first };
    y += (first ? 0 : Math.max(pendingMb, b.top)) + b.height;
    pendingMb = b.bottom;
    notes = notes.concat(mine); notesH += mineH;
    first = false;
    blockPage.set(b.pos, page);
  }
  const used = y + pendingMb;
  return { breaks, startPull: blocks[0]?.top ?? 0, endFill: Math.max(0, Math.floor(contentH - used) - 1), endNotes: notes, pages: page, blockPage };
}

function measure(view: EditorView): Measured[] {
  const out: Measured[] = [];
  // Con zoom, getBoundingClientRect da medidas escaladas; se vuelven a píxeles de página.
  const scale = view.dom.getBoundingClientRect().width / Math.max(1, view.dom.offsetWidth) || 1;
  view.state.doc.forEach((node, pos) => {
    const el = view.nodeDOM(pos) as HTMLElement | null;
    const notes: string[] = [];
    node.descendants((n) => { if (n.type.name === "footnote") notes.push(String(n.attrs.text ?? "")); });
    if (!el || !(el instanceof HTMLElement)) { out.push({ pos, top: 0, height: 0, bottom: 0, forced: node.type.name === "pageBreak", notes }); return; }
    const cs = getComputedStyle(el);
    out.push({ pos, top: parseFloat(cs.marginTop) || 0, height: el.getBoundingClientRect().height / scale, bottom: parseFloat(cs.marginBottom) || 0, forced: node.type.name === "pageBreak", notes, keepNext: node.type.name === "heading" });
  });
  return out;
}

function chromeRow(text: string, page: number, s: PaginationStorage, cls: string) {
  const row = document.createElement("div");
  row.className = `folio-pg-chrome ${cls}`;
  const hide = !text.trim() || (s.chrome.differentFirst && page === 1);
  for (const part of splitChrome(hide ? "" : text)) {
    const span = document.createElement("span");
    span.textContent = fillFields(part, { page, pages: s.pages, title: s.title });
    row.append(span);
  }
  return row;
}

function notesBox(notes: { n: number; text: string }[]) {
  const box = document.createElement("div");
  box.className = "folio-pg-notes";
  for (const x of notes) {
    const p = document.createElement("div");
    const sup = document.createElement("sup"); sup.textContent = String(x.n);
    p.append(sup, document.createTextNode(` ${x.text}`));
    box.append(p);
  }
  return box;
}

/** Pie de una página (relleno, notas y pie) + separación + encabezado de la siguiente. */
function pageWidget(kind: "start" | "break" | "end", page: number, fill: number, notes: { n: number; text: string }[], s: PaginationStorage, pull = 0) {
  const g = s.geometry!;
  const dom = document.createElement("div");
  dom.className = `folio-pg folio-pg-${kind}`;
  // Anula el margen superior del primer bloque de la página (los márgenes se solapan con este negativo).
  if (pull) dom.style.marginBottom = `${-pull}px`;
  dom.contentEditable = "false";
  dom.style.setProperty("--pg-pad-x", `${g.padX}px`);
  if (kind !== "start") {
    const end = document.createElement("div");
    end.className = "folio-pg-end";
    end.style.height = `${fill + g.padY}px`;
    if (notes.length) end.append(notesBox(notes));
    const foot = chromeRow(s.chrome.footer, page, s, "is-footer");
    foot.style.height = `${g.padY}px`;
    end.append(foot);
    dom.append(end);
  }
  if (kind === "break") {
    const gap = document.createElement("div");
    gap.className = "folio-pg-gap";
    gap.style.height = `${PAGE_GAP}px`;
    dom.append(gap);
  }
  if (kind !== "end") {
    const head = chromeRow(s.chrome.header, kind === "start" ? 1 : page + 1, s, "is-header");
    head.style.height = `${g.padY}px`;
    dom.append(head);
  }
  return dom;
}

/**
 * Paginación real: mide cada bloque y separa las páginas con huecos del tamaño exacto, de modo que lo que se
 * ve es lo que se imprime. Encabezados, pies y notas al pie viven en esos huecos.
 */
export const Pagination = Extension.create<Record<string, never>, PaginationStorage>({
  name: "folioPagination",
  addStorage: () => ({ geometry: null, chrome: { header: "", footer: "", differentFirst: false }, title: "", pages: 1, blockPage: new Map() }),
  addProseMirrorPlugins() {
    const storage = this.storage;
    return [new Plugin<DecorationSet>({
      key,
      state: {
        init: () => DecorationSet.empty,
        apply: (tr, old) => {
          const next = tr.getMeta(key) as DecorationSet | undefined;
          return next ?? old.map(tr.mapping, tr.doc);
        },
      },
      props: { decorations: (state) => key.getState(state) },
      view: (view) => {
        let frame = 0; let sig = ""; let dead = false;
        const run = () => {
          frame = 0;
          // El editor se recrea (p. ej. al compartir el documento): este ya no se mide.
          if (dead || view.isDestroyed) return;
          const g = storage.geometry;
          if (!g) { if (sig) { sig = ""; view.dispatch(view.state.tr.setMeta(key, DecorationSet.empty)); } return; }
          const contentH = g.height - 2 * g.padY;
          const lay = layoutPages(measure(view), contentH, g.width - 2 * g.padX);
          storage.pages = lay.pages; storage.blockPage = lay.blockPage;
          const next = JSON.stringify([g, storage.chrome, storage.title, lay.breaks, lay.endFill, lay.endNotes, view.state.doc.content.size]);
          if (next === sig) return;
          sig = next;
          const s = storage;
          const base = JSON.stringify([g, s.chrome, s.title, lay.pages]);
          const widget = (pos: number, side: number, kind: "start" | "break" | "end", page: number, fill: number, notes: { n: number; text: string }[], pull = 0) =>
            Decoration.widget(pos, () => pageWidget(kind, page, fill, notes, s, pull), { side, key: `${kind}${page}:${fill}:${pull}:${JSON.stringify(notes)}:${base}`, ignoreSelection: true });
          const decos = [
            widget(0, -1, "start", 1, 0, [], lay.startPull),
            ...lay.breaks.map((b, i) => widget(b.pos, -1, "break", i + 1, b.fill, b.notes, b.pull)),
            widget(view.state.doc.content.size, 1, "end", lay.pages, lay.endFill, lay.endNotes),
          ];
          view.dispatch(view.state.tr.setMeta(key, DecorationSet.create(view.state.doc, decos)).setMeta("addToHistory", false));
          view.dom.dispatchEvent(new CustomEvent("folio-pages", { detail: lay.pages }));
        };
        const schedule = () => { if (!frame && !dead) frame = requestAnimationFrame(run); };
        const onLoad = () => schedule();
        view.dom.addEventListener("load", onLoad, true);
        window.addEventListener("resize", onLoad);
        void document.fonts?.ready.then(onLoad);
        storage.refresh = schedule;
        schedule();
        return {
          update: (v, prev) => { if (!v.state.doc.eq(prev.doc)) schedule(); },
          destroy: () => { dead = true; cancelAnimationFrame(frame); view.dom.removeEventListener("load", onLoad, true); window.removeEventListener("resize", onLoad); },
        };
      },
    })];
  },
});

/** Cambia la página, los encabezados o el título y vuelve a paginar. */
export function configurePagination(editor: Editor, opts: { geometry: PageGeometry | null; chrome: PageChrome; title: string; styleKey?: string }) {
  const s = (editor.storage as unknown as { folioPagination: PaginationStorage }).folioPagination;
  if (!s) return;
  const same = JSON.stringify([s.geometry, s.chrome, s.title, s.styleKey]) === JSON.stringify([opts.geometry, opts.chrome, opts.title, opts.styleKey]);
  Object.assign(s, opts);
  if (!same && !editor.isDestroyed) s.refresh?.();
}

export const pageCount = (editor: Editor | null) => (editor?.storage as unknown as { folioPagination?: PaginationStorage } | undefined)?.folioPagination?.pages ?? 1;
