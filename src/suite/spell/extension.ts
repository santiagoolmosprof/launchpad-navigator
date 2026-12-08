import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { checkWords, isWrong, onSpellChange, spellEnabled, words } from "./spell";

/**
 * Subrayado ortográfico para los editores de la suite (Folio y Guion). Marca con una línea
 * ondulada las palabras que el diccionario no conoce; con clic derecho se abre el menú de
 * sugerencias (SpellMenu). No marca la palabra que se está escribiendo.
 */
export const spellKey = new PluginKey<DecorationSet>("suiteSpell");
export type SpellMenuDetail = { word: string; from: number; to: number; x: number; y: number };

export interface SpellOptions {
  /** Palabras que esta app da por buenas (p. ej. los personajes de un guion). */
  ignore: () => Set<string>;
  /** Nodos de texto que no se revisan (código…). */
  skipNode: (node: PMNode) => boolean;
}

function build(state: EditorState, ignore: Set<string>, typing: number | null): DecorationSet {
  if (!spellEnabled()) return DecorationSet.empty;
  const decos: Decoration[] = [];
  state.doc.descendants((node, pos, parent) => {
    if (node.type.name === "codeBlock") return false;
    if (!node.isText || !node.text) return true;
    if (parent && parent.type.name === "codeBlock") return false;
    if (node.marks.some((m) => m.type.name === "code" || m.type.name === "link" || m.type.name === "deletion")) return false;
    for (const { word, index } of words(node.text)) {
      const from = pos + index;
      const to = from + word.length;
      if (typing !== null && typing >= from && typing <= to) continue;
      if (ignore.has(word) || ignore.has(word.toLowerCase())) continue;
      if (isWrong(word)) decos.push(Decoration.inline(from, to, { class: "st-misspelled", "data-word": word }));
    }
    return false;
  });
  return DecorationSet.create(state.doc, decos);
}

function collect(doc: PMNode): string[] {
  const out: string[] = [];
  doc.descendants((node) => { if (node.isText && node.text) for (const { word } of words(node.text)) out.push(word); return !node.isText; });
  return out;
}

export const SpellCheck = Extension.create<SpellOptions>({
  name: "suiteSpell",
  addOptions() { return { ignore: () => new Set<string>(), skipNode: () => false }; },
  addProseMirrorPlugins() {
    const opts = this.options;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let view: EditorView | null = null;
    // Palabra en curso: la que toca el cursor justo después de escribir.
    let typing: number | null = null;
    const refresh = () => { if (view && !view.isDestroyed) view.dispatch(view.state.tr.setMeta(spellKey, "refresh").setMeta("addToHistory", false)); };
    const schedule = (delay = 450) => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (view && spellEnabled()) void checkWords(collect(view.state.doc)).then(refresh); }, delay);
    };
    return [new Plugin<DecorationSet>({
      key: spellKey,
      state: {
        init: () => DecorationSet.empty,
        apply(tr, set, _old, state) {
          if (tr.getMeta(spellKey) === "refresh") return build(state, opts.ignore(), typing);
          if (tr.docChanged) {
            typing = tr.selection.empty ? tr.selection.head : null;
            return set.map(tr.mapping, tr.doc).remove(set.find(tr.selection.from - 40, tr.selection.to + 40));
          }
          if (tr.selectionSet && typing !== null && Math.abs(tr.selection.head - typing) > 0) { typing = null; return build(state, opts.ignore(), null); }
          return set;
        },
      },
      view: (v) => {
        view = v;
        const off = onSpellChange(() => { if (spellEnabled()) schedule(0); refresh(); });
        v.dom.setAttribute("spellcheck", "false");
        schedule(300);
        return {
          update(v2, prev) { view = v2; if (!v2.state.doc.eq(prev.doc)) schedule(); },
          destroy() { clearTimeout(timer); off(); view = null; },
        };
      },
      props: {
        decorations: (state) => spellKey.getState(state),
        handleDOMEvents: {
          contextmenu(v, ev) {
            const el = (ev.target as HTMLElement).closest?.(".st-misspelled") as HTMLElement | null;
            if (!el) return false;
            const word = el.dataset.word ?? el.textContent ?? "";
            const pos = v.posAtDOM(el, 0);
            ev.preventDefault();
            v.dom.dispatchEvent(new CustomEvent<SpellMenuDetail>("st-spell-menu", { detail: { word, from: pos, to: pos + word.length, x: ev.clientX, y: ev.clientY } }));
            return true;
          },
        },
      },
    })];
  },
});
