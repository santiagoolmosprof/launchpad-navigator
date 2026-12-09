import { Extension, Node } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { Focus, Placeholder, UndoRedo } from "@tiptap/extensions";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { DUAL_INDENT, lineBlockIds, speechEnd, speechRows, type ScriptPage } from "../lib/paginate";
import type { BlockType, ScriptBlock, ScriptFormat } from "../lib/types";
import { comicNumbering, isHidden, keyElements, nextOnEnter, tabNext } from "../lib/formats";
import { uid } from "../lib/utils";

import { tt } from "@/suite/i18n";
/**
 * Editor de guion sobre TipTap. El documento es una lista de bloques «scriptBlock» de texto
 * plano con dos atributos: id (el mismo que en el modelo) y el (tipo de elemento). La paginación
 * se calcula con el mismo modelo de líneas que el PDF y se dibuja con decoraciones: saltos de
 * página, números de página, (MORE)/(CONT'D), números de escena y marcas de revisión.
 */

export const NEXT_ON_ENTER: Partial<Record<BlockType, BlockType>> = {
  sceneHeading: "action", action: "action", character: "dialogue", parenthetical: "dialogue", dialogue: "action",
  transition: "sceneHeading", shot: "action", centered: "action", lyrics: "lyrics", sound: "action", music: "action",
  section: "sceneHeading", synopsis: "action", note: "action", pageBreak: "action", panel: "action", caption: "action", sfx: "action",
};

/** Formato del guion abierto (el editor lo consulta al pulsar Intro, Tab o los atajos). */
let formatSource: () => ScriptFormat | undefined = () => undefined;
export function setFormatSource(fn: () => ScriptFormat | undefined) { formatSource = fn; }
export const currentFormat = () => formatSource();
const TAB_NEXT: Partial<Record<BlockType, BlockType>> = { action: "character", character: "action", dialogue: "parenthetical", parenthetical: "dialogue", sceneHeading: "action", transition: "action" };
const TAB_PREV: Partial<Record<BlockType, BlockType>> = { action: "sceneHeading", character: "action", dialogue: "character", parenthetical: "dialogue", transition: "character", sceneHeading: "transition" };
export const KEY_ELEMENTS: BlockType[] = ["sceneHeading", "action", "character", "parenthetical", "dialogue", "transition", "shot", "section", "note"];

export const PLACEHOLDERS: Partial<Record<BlockType, string>> = {
  sceneHeading: tt("INT. LUGAR - DÍA"), action: tt("Describe lo que se ve y se oye…"), character: tt("NOMBRE"), parenthetical: tt("(acotación)"),
  dialogue: tt("Diálogo…"), transition: tt("CORTE A:"), shot: tt("PLANO"), centered: tt("Texto centrado"), lyrics: tt("Letra de la canción"), section: tt("ACTO"), synopsis: tt("Sinopsis de la escena"), note: tt("Nota"), sound: tt("Sonido"), music: tt("Música"),
  panel: tt("VIÑETA"), caption: tt("Texto de la cartela"), sfx: tt("¡BOOM!"),
};

export const ScriptBlockNode = Node.create({
  name: "scriptBlock",
  group: "block",
  content: "text*",
  marks: "",
  defining: true,
  addAttributes() {
    return {
      id: { default: null, parseHTML: (el) => el.getAttribute("data-id"), renderHTML: (a) => (a.id ? { "data-id": a.id } : {}) },
      el: { default: "action", parseHTML: (el) => el.getAttribute("data-el") ?? "action", renderHTML: (a) => ({ "data-el": a.el, class: `gs-el gs-${a.el}` }) },
      // Personaje que habla a la vez que el anterior (diálogo simultáneo).
      dual: { default: false, keepOnSplit: false, parseHTML: (el) => el.getAttribute("data-dual") === "1", renderHTML: (a) => (a.dual ? { "data-dual": "1" } : {}) },
    };
  },
  parseHTML: () => [{ tag: "p[data-el]" }, { tag: "p" }],
  renderHTML: ({ HTMLAttributes }) => ["p", HTMLAttributes, 0],
});

export const ScriptDocument = Document.extend({ content: "scriptBlock+" });

export function blocksToContent(blocks: ScriptBlock[]) {
  return {
    type: "doc",
    content: (blocks.length ? blocks : [{ id: uid("b"), type: "action" as BlockType, text: "" }]).map((b) => ({
      type: "scriptBlock", attrs: { id: b.id, el: b.type, dual: !!b.dual }, content: b.text ? [{ type: "text", text: b.text }] : [],
    })),
  };
}

export type PMBlock = { id: string; type: BlockType; text: string; dual: boolean; pos: number; size: number };
export function readBlocks(doc: PMNode): PMBlock[] {
  const out: PMBlock[] = [];
  doc.forEach((n, pos) => out.push({ id: n.attrs.id as string, type: n.attrs.el as BlockType, text: n.textContent, dual: !!n.attrs.dual, pos, size: n.nodeSize }));
  return out;
}

/** Cambia el tipo del bloque del cursor. Una acotación vacía recibe sus paréntesis. */
export function setElement(state: EditorState, dispatch: ((tr: Transaction) => void) | undefined, el: BlockType) {
  const { $from } = state.selection;
  const node = $from.parent;
  if (node.type.name !== "scriptBlock") return false;
  if (!dispatch) return true;
  const pos = $from.before();
  const tr = state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, el });
  if (el === "parenthetical" && !node.textContent) { tr.insertText("()", pos + 1); tr.setSelection(TextSelection.create(tr.doc, pos + 2)); }
  if (node.attrs.el === "parenthetical" && el !== "parenthetical" && /^\(\)$/.test(node.textContent)) tr.delete(pos + 1, pos + 3);
  dispatch(tr.scrollIntoView());
  return true;
}

function splitTo(state: EditorState, dispatch: ((tr: Transaction) => void) | undefined, el: BlockType) {
  if (!dispatch) return true;
  const tr = state.tr;
  if (!state.selection.empty) tr.deleteSelection();
  const pos = tr.selection.from;
  tr.split(pos, 1, [{ type: state.schema.nodes.scriptBlock, attrs: { id: null, el } }]);
  if (el === "parenthetical") { const p = tr.selection.from; tr.insertText("()", p); tr.setSelection(TextSelection.create(tr.doc, p + 1)); }
  dispatch(tr.scrollIntoView());
  return true;
}

export const ScriptKeys = Extension.create({
  name: "scriptKeys",
  addKeyboardShortcuts() {
    const shortcuts: Record<string, () => boolean> = {
      "Mod-Shift-d": () => { toggleDual(this.editor.state, this.editor.view.dispatch); return true; },
      Enter: () => {
        const { state, view } = this.editor;
        const { $from } = state.selection;
        const node = $from.parent;
        const el = node.attrs.el as BlockType;
        // Intro en un elemento vacío lo convierte en acción, como en los programas de guion.
        if (!node.textContent && el !== "action") return setElement(state, view.dispatch, "action");
        if (el === "parenthetical" && node.textContent === "()") return setElement(state, view.dispatch, "dialogue");
        // En una acotación, el cursor justo antes del «)» cuenta como final del bloque.
        if (el === "parenthetical" && node.textContent.endsWith(")") && $from.parentOffset === node.content.size - 1) {
          const tr = state.tr.setSelection(TextSelection.create(state.doc, $from.pos + 1));
          tr.split(tr.selection.from, 1, [{ type: state.schema.nodes.scriptBlock, attrs: { id: null, el: "dialogue" } }]);
          view.dispatch(tr.scrollIntoView());
          return true;
        }
        const atEnd = $from.parentOffset === node.content.size;
        return splitTo(state, view.dispatch, atEnd ? nextOnEnter(formatSource(), el) ?? NEXT_ON_ENTER[el] ?? "action" : el);
      },
      "Shift-Enter": () => this.editor.commands.insertContent("\n"),
      Tab: () => {
        const { state, view } = this.editor;
        const el = state.selection.$from.parent.attrs.el as BlockType;
        return setElement(state, view.dispatch, tabNext(formatSource(), el, false) ?? TAB_NEXT[el] ?? "action");
      },
      "Shift-Tab": () => {
        const { state, view } = this.editor;
        const el = state.selection.$from.parent.attrs.el as BlockType;
        return setElement(state, view.dispatch, tabNext(formatSource(), el, true) ?? TAB_PREV[el] ?? "action");
      },
    };
    KEY_ELEMENTS.forEach((_el, i) => { shortcuts[`Mod-Alt-${i + 1}`] = () => setElement(this.editor.state, this.editor.view.dispatch, keyElements(formatSource())[i] ?? "action"); });
    return shortcuts;
  },
});

const HEADING_RE = /^(INT|EXT|INT\.\/EXT|EXT\.\/INT|I\/E)\.\s/i;
const TRANSITION_RE = /^[A-ZÁÉÍÓÚÑ ]+ (A|TO):$/;

/** Ids únicos y detección automática de encabezados («INT. ») y transiciones («CORTE A:»). */
const housekeeping = new Plugin({
  key: new PluginKey("guion-housekeeping"),
  appendTransaction(trs, _old, state) {
    if (!trs.some((t) => t.docChanged)) return null;
    const tr = state.tr;
    const seen = new Set<string>();
    state.doc.forEach((n, pos) => {
      const id = n.attrs.id as string | null;
      if (!id || seen.has(id)) { const nid = uid("b"); tr.setNodeMarkup(pos, undefined, { ...n.attrs, id: nid }); seen.add(nid); } else seen.add(id);
    });
    const format = formatSource();
    // Cómic: páginas y viñetas se numeran solas («PÁGINA 3», «VIÑETA 2»).
    if (format === "comic") {
      const list: { id: string; type: BlockType; text: string; pos: number }[] = [];
      tr.doc.forEach((n, pos) => list.push({ id: `${pos}`, type: n.attrs.el as BlockType, text: n.textContent, pos }));
      const { rename } = comicNumbering(list);
      // De atrás adelante para que las posiciones sigan valiendo.
      for (const b of [...list].reverse()) {
        const want = rename.get(b.id);
        if (want === undefined) continue;
        const node = tr.doc.nodeAt(b.pos)!;
        // Solo cambia el prefijo («PÁGINA 2»); lo escrito detrás se queda donde está.
        const oldHead = /^\s*\S+\s*\d*/.exec(node.textContent)?.[0] ?? "";
        const newHead = /^\S+ \d+/.exec(want)![0];
        if (!node.textContent) tr.insertText(newHead, b.pos + 1);
        else tr.insertText(newHead, b.pos + 1, b.pos + 1 + oldHead.length);
      }
    }
    const { $from } = state.selection;
    const cur = $from.depth ? $from.parent : null;
    if (cur?.attrs.el === "action" && format !== "comic" && format !== "theatre") {
      const t = cur.textContent;
      if (HEADING_RE.test(t)) tr.setNodeMarkup($from.before(), undefined, { ...cur.attrs, el: "sceneHeading", id: tr.doc.nodeAt($from.before())?.attrs.id ?? cur.attrs.id });
      else if (TRANSITION_RE.test(t)) tr.setNodeMarkup($from.before(), undefined, { ...cur.attrs, el: "transition", id: tr.doc.nodeAt($from.before())?.attrs.id ?? cur.attrs.id });
    }
    return tr.steps.length ? tr.setMeta("addToHistory", true) : null;
  },
});

export type PaginationOptions = {
  paginate: (blocks: ScriptBlock[]) => ScriptPage[];
  sceneNumbers: Map<string, string>;
  changed: Set<string>;
  showSceneNumbers: boolean;
  showPages: boolean;
  /** Líneas por página (55 en Letter, 59 en A4) y diálogo a doble espacio (multicámara). */
  lines: number;
  double: boolean;
  /** Formato del guion (teatro y cómic cambian la maquetación y la numeración). */
  format?: ScriptFormat;
  /** Revisión en curso (a partir de la segunda): sus páginas cambiadas llevan su nombre. */
  revision?: { name: string; date: string } | null;
};
export const paginationKey = new PluginKey<{ deco: DecorationSet; pages: ScriptPage[] }>("guion-pagination");
const HIDDEN_ALWAYS = new Set<BlockType>(["synopsis", "note", "pageBreak"]);

function el(tag: string, cls: string, text?: string) { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; }

function breakWidget(endFill: number, label: string | null, more: boolean, contd: string | null, inline: boolean, rev: string | null = null) {
  const root = el(inline ? "span" : "div", `gs-break${inline ? " is-inline" : ""}`);
  root.contentEditable = "false";
  if (more) root.appendChild(el("span", "gs-more", "(MORE)"));
  const end = el("span", "gs-page-end"); end.style.height = `calc(${endFill} * var(--line) + var(--pad-b))`; root.appendChild(end);
  if (label !== null) {
    root.appendChild(el("span", "gs-gap"));
    const start = el("span", "gs-page-start");
    if (rev) start.appendChild(el("span", "gs-page-rev", rev));
    start.appendChild(el("span", "gs-pnum", `${label}.`)); root.appendChild(start);
    if (contd) root.appendChild(el("span", "gs-contd", contd));
  }
  return root;
}

function buildDecorations(doc: PMNode, opts: PaginationOptions) {
  const HIDDEN = { has: (t: BlockType) => HIDDEN_ALWAYS.has(t) || isHidden(opts.format, t) };
  const blocks = readBlocks(doc);
  const pos = new Map(blocks.map((b) => [b.id, b]));
  const indexOf = new Map(blocks.map((b, i) => [b.id, i]));
  const decos: Decoration[] = [];
  const PAGE_LINES = opts.lines;
  const pages = opts.showPages ? opts.paginate(blocks.map(({ id, type, text, dual }) => ({ id, type, text, ...(dual ? { dual } : {}) }))) : [];
  // Diálogo simultáneo: la columna izquierda se estrecha y la derecha sube a su altura.
  const dualCls = new Map<string, string>();
  const dualStyle = new Map<string, string>();
  blocks.forEach((b, i) => {
    if (b.type !== "character" || !b.dual || i === 0) return;
    let li = i - 1;
    while (li > 0 && blocks[li].type !== "character") { if (!["parenthetical", "dialogue", "section", "synopsis", "note"].includes(blocks[li].type)) return; li--; }
    if (blocks[li]?.type !== "character" || speechEnd(blocks, li) !== i) return;
    const end = speechEnd(blocks, i);
    const L = speechRows(blocks, li, i, opts.double);
    const R = speechRows(blocks, i, end, opts.double);
    for (let k = li; k < i; k++) dualCls.set(blocks[k].id, `gs-dual gs-dual-l`);
    for (let k = i; k < end; k++) dualCls.set(blocks[k].id, `gs-dual gs-dual-r`);
    const firstR = blocks.slice(i, end).find((b) => !HIDDEN.has(b.type));
    const lastR = blocks.slice(i, end).filter((b) => !HIDDEN.has(b.type)).at(-1);
    if (firstR) dualStyle.set(firstR.id, `margin-top: calc(${-L} * var(--line));`);
    if (lastR) dualStyle.set(lastR.id, `${dualStyle.get(lastR.id) ?? ""} margin-bottom: calc(${Math.max(0, L - R)} * var(--line));`);
  });
  const topIds = new Set<string>();
  // Cómic: viñetas por página y número de bocadillo, en el margen.
  const comic = opts.format === "comic" ? (() => {
    const { panels, balloons } = comicNumbering(blocks);
    const margin = new Map<string, string>();
    panels.forEach((n, id) => margin.set(id, `${n} ${n === 1 ? "viñeta" : "viñetas"}`));
    for (const b of blocks) {
      const n = balloons.get(b.id);
      if (n !== undefined) margin.set(b.id, b.type === "caption" ? `${n} · CARTELA` : b.type === "sfx" ? `${n} · SFX` : String(n));
    }
    return { margin };
  })() : null;
  const revLabel = opts.revision ? `Rev. ${opts.revision.name} (${opts.revision.date})` : null;
  const pageRev = (p: ScriptPage) => (revLabel && p.lines.some((l) => lineBlockIds(l).some((id) => opts.changed.has(id))) ? revLabel : null);
  pages.forEach((page, i) => {
    if (i === 0) return;
    const prev = pages[i - 1];
    const fill = Math.max(0, PAGE_LINES - prev.lines.length);
    const firstReal = page.lines.find((l) => !l.continuation);
    const contdLine = page.lines[0]?.continuation ? page.lines[0].text : null;
    const more = !!prev.lines.at(-1)?.continuation;
    if (!firstReal) return;
    const b = pos.get(firstReal.blockId);
    if (!b) return;
    const lineIdx = firstReal.line ?? 0;
    if (lineIdx <= 0) {
      topIds.add(b.id);
      // El salto va antes del bloque y de los bloques ocultos (acto, nota…) que lo preceden.
      let k = indexOf.get(b.id)!;
      while (k > 0 && HIDDEN.has(blocks[k - 1].type) && blocks[k - 1].type !== "pageBreak") k--;
      decos.push(Decoration.widget(blocks[k].pos, () => breakWidget(fill, page.label, more, contdLine, false, pageRev(page)), { side: -1, key: `pb-${i}-${fill}-${page.label}-${more}-${contdLine}-${pageRev(page)}` }));
    } else {
      const at = b.pos + 1 + (firstReal.start ?? 0);
      decos.push(Decoration.widget(at, () => breakWidget(fill, page.label, more, contdLine, true, pageRev(page)), { side: -1, key: `pbi-${i}-${fill}-${page.label}-${more}-${contdLine}-${pageRev(page)}` }));
    }
  });
  if (pages.length) {
    const last = pages.at(-1)!;
    decos.push(Decoration.widget(doc.content.size, () => breakWidget(Math.max(0, PAGE_LINES - last.lines.length), null, false, null, false), { side: 1, key: `pend-${last.lines.length}` }));
  }
  for (const b of blocks) {
    const cls: string[] = [];
    if (topIds.has(b.id) || b === blocks[0]) cls.push("gs-top");
    if (opts.changed.has(b.id)) cls.push("is-changed");
    if (HIDDEN.has(b.type)) cls.push("gs-margin");
    const margin = comic?.margin.get(b.id);
    const dual = dualCls.get(b.id);
    if (dual) cls.push(dual);
    const style = dualStyle.get(b.id);
    const ind = dual ? DUAL_INDENT[dual.endsWith("l") ? "l" : "r"][b.type] : undefined;
    if (cls.length || style || margin) decos.push(Decoration.node(b.pos, b.pos + b.size, { class: cls.join(" "), ...(margin ? { "data-margin": margin } : {}), ...(style || ind !== undefined ? { style: `${style ?? ""}${ind !== undefined ? ` --ind: ${ind}ch;` : ""}` } : {}) }));
    if (b.type === "sceneHeading" && opts.showSceneNumbers && opts.format !== "comic") {
      const n = opts.sceneNumbers.get(b.id);
      if (n) decos.push(Decoration.widget(b.pos + 1, () => { const s = el("span", "gs-scene-num"); s.contentEditable = "false"; s.dataset.n = n; return s; }, { side: -1, key: `sn-${b.id}-${n}`, ignoreSelection: true }));
    }
  }
  return { deco: DecorationSet.create(doc, decos), pages };
}

export const Pagination = Extension.create<{ options: PaginationOptions }, { options: PaginationOptions }>({
  name: "guionPagination",
  addOptions() {
    return { options: { paginate: () => [], sceneNumbers: new Map(), changed: new Set(), showSceneNumbers: true, showPages: true, lines: 55, double: false } };
  },
  addStorage() {
    return { options: this.options.options };
  },
  addProseMirrorPlugins() {
    const ext = { get options() { return storage; } };
    const storage = this.storage;
    return [
      housekeeping,
      new Plugin({
        key: paginationKey,
        state: {
          init: (_, state) => buildDecorations(state.doc, ext.options.options),
          apply: (tr, value, _old, state) => (tr.docChanged || tr.getMeta(paginationKey) ? buildDecorations(state.doc, ext.options.options) : value),
        },
        props: { decorations: (state) => paginationKey.getState(state)?.deco },
      }),
    ];
  },
});

export function scriptExtensions() {
  return [
    ScriptDocument, Text, ScriptBlockNode, UndoRedo.configure({ depth: 400 }), ScriptKeys, Pagination,
    Placeholder.configure({ placeholder: ({ node }) => PLACEHOLDERS[node.attrs.el as BlockType] ?? "", showOnlyCurrent: true }),
    // Modo concentración: el párrafo actual lleva .has-focus y el resto se atenúa.
    Focus.configure({ className: "has-focus", mode: "shallowest" }),
  ];
}

/**
 * Diálogo simultáneo: marca (o desmarca) el personaje de la intervención donde está el cursor para que se
 * imprima a la derecha de la intervención anterior. Devuelve un mensaje si no se puede.
 */
export function toggleDual(state: EditorState, dispatch: (tr: Transaction) => void): string | null {
  const blocks = readBlocks(state.doc);
  const pos = state.selection.$from.before(1);
  let i = blocks.findIndex((b) => b.pos === pos);
  while (i > 0 && (blocks[i].type === "dialogue" || blocks[i].type === "parenthetical")) i--;
  const ch = blocks[i];
  if (!ch || ch.type !== "character") return "Coloca el cursor en una intervención (personaje o diálogo).";
  if (!ch.dual) {
    let j = i - 1;
    while (j >= 0 && (blocks[j].type === "dialogue" || blocks[j].type === "parenthetical")) j--;
    if (j < 0 || j === i - 1 || blocks[j].type !== "character") return "El diálogo simultáneo necesita otra intervención justo antes.";
  }
  dispatch(state.tr.setNodeAttribute(ch.pos, "dual", !ch.dual));
  return null;
}
