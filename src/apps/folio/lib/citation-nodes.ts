import { Extension, mergeAttributes, Node } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { bibliography, BIB_TITLE, citedOrder, citeLabel, type CiteStyle, type Seg, type Source } from "./citations";

import { tt } from "@/suite/i18n";
/**
 * Citas en el texto (`<span data-citation="id1,id2" data-locator>`) y bibliografía
 * (`<div data-bibliography>`). Su texto se guarda en el propio nodo (así viaja tal cual en el HTML,
 * las exportaciones y la colaboración) y un plugin lo recalcula cuando cambian las fuentes, el
 * estilo o el orden de las citas.
 */
declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    citations: {
      insertCitation: (ids: string[], locator?: string) => ReturnType;
      insertBibliography: () => ReturnType;
    };
  }
}

export interface CitationContext { sources: Source[]; style: CiteStyle }
export const citationKey = new PluginKey("folio-citations");
/** Meta para forzar el recálculo (al cambiar las fuentes o el estilo). */
export const REFRESH_CITATIONS = "folio-citations-refresh";

export type CitationEdit = { pos: number; ids: string[]; locator: string };
export interface CitationOptions { context: () => CitationContext; onEdit: (e: CitationEdit) => void }

export const Citation = Node.create<CitationOptions>({
  name: "citation",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addOptions: () => ({ context: () => ({ sources: [], style: "apa" as CiteStyle }), onEdit: () => {} }),
  addAttributes: () => ({
    ids: { default: "", parseHTML: (el: HTMLElement) => el.getAttribute("data-citation") ?? "", renderHTML: (a: Record<string, unknown>) => ({ "data-citation": a.ids }) },
    locator: { default: "", parseHTML: (el: HTMLElement) => el.getAttribute("data-locator") ?? "", renderHTML: (a: Record<string, unknown>) => (a.locator ? { "data-locator": a.locator } : {}) },
    label: { default: "", parseHTML: (el: HTMLElement) => el.textContent ?? "", renderHTML: () => ({}) },
  }),
  parseHTML: () => [{ tag: "span[data-citation]", priority: 60 }],
  renderHTML: ({ node, HTMLAttributes }) => ["span", mergeAttributes(HTMLAttributes, { class: "folio-citation", title: tt("Doble clic para editar la cita") }), (node.attrs.label as string) || "(cita)"],
  renderText: ({ node }) => node.attrs.label as string,
  addCommands() {
    return {
      insertCitation: (ids, locator = "") => ({ commands }) => commands.insertContent({ type: this.name, attrs: { ids: ids.join(","), locator } }),
      insertBibliography: () => ({ state, commands }) => {
        const { $from } = state.selection;
        const pos = $from.depth > 0 ? $from.after(1) : $from.pos;
        return commands.insertContentAt(pos, { type: "bibliography" });
      },
    };
  },
  addProseMirrorPlugins() {
    const opts = this.options;
    return [new Plugin({
      key: citationKey,
      props: {
        handleDoubleClickOn: (_view, pos, node) => {
          if (node.type.name !== "citation") return false;
          opts.onEdit({ pos, ids: String(node.attrs.ids).split(",").filter(Boolean), locator: node.attrs.locator as string });
          return true;
        },
      },
      appendTransaction: (trs, _old, state) => {
        if (!trs.some((t) => t.docChanged || t.getMeta(REFRESH_CITATIONS))) return null;
        // Las transacciones remotas (colaboración) ya traen el texto calculado por quien las hizo.
        if (trs.every((t) => t.getMeta("y-sync$") && !t.getMeta(REFRESH_CITATIONS))) return null;
        return refreshCitations(state.doc, state.tr, opts.context());
      },
    })];
  },
});

/** Recalcula el texto de citas y bibliografías. Devuelve la transacción si algo cambió. */
export function refreshCitations<T extends { setNodeMarkup: (pos: number, type: undefined, attrs: Record<string, unknown>) => T; steps: readonly unknown[] }>(doc: PMNode, tr: T, ctx: CitationContext): T | null {
  const cites: { pos: number; node: PMNode; ids: string[] }[] = [];
  const bibs: { pos: number; node: PMNode }[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "citation") cites.push({ pos, node, ids: String(node.attrs.ids).split(",").filter(Boolean) });
    else if (node.type.name === "bibliography") bibs.push({ pos, node });
  });
  if (!cites.length && !bibs.length) return null;
  const byId = new Map(ctx.sources.map((s) => [s.id, s]));
  const order = citedOrder(cites.map((c) => c.ids)).filter((id) => byId.has(id));
  const numbers = new Map(order.map((id, i) => [id, i + 1]));
  for (const c of cites) {
    const label = citeLabel(ctx.style, c.ids.map((id) => byId.get(id)).filter((s): s is Source => !!s), c.node.attrs.locator as string, numbers);
    if (label !== c.node.attrs.label) tr.setNodeMarkup(c.pos, undefined, { ...c.node.attrs, label });
  }
  if (bibs.length) {
    const entries = JSON.stringify(bibliography(ctx.style, ctx.sources, order));
    const title = BIB_TITLE[ctx.style];
    for (const b of bibs) if (b.node.attrs.entries !== entries || b.node.attrs.title !== title) tr.setNodeMarkup(b.pos, undefined, { ...b.node.attrs, entries, title });
  }
  return tr.steps.length ? tr : null;
}

const segs = (json: string): Seg[][] => { try { const v = JSON.parse(json); return Array.isArray(v) ? v : []; } catch { return []; } };

export const Bibliography = Node.create({
  name: "bibliography",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes: () => ({
    title: { default: "Referencias", parseHTML: (el: HTMLElement) => el.getAttribute("data-title") ?? "Referencias", renderHTML: (a: Record<string, unknown>) => ({ "data-title": a.title }) },
    entries: { default: "[]", parseHTML: (el: HTMLElement) => el.getAttribute("data-entries") ?? "[]", renderHTML: (a: Record<string, unknown>) => ({ "data-entries": a.entries }) },
  }),
  parseHTML: () => [{ tag: "div[data-bibliography]", priority: 60 }],
  renderHTML: ({ node, HTMLAttributes }) => {
    const list = segs(node.attrs.entries as string);
    return ["div", mergeAttributes(HTMLAttributes, { "data-bibliography": "true", class: "folio-bibliography" }),
      ["h2", {}, node.attrs.title as string],
      ...(list.length ? list.map((e) => ["p", { class: "folio-bib-entry" }, ...e.map((s) => (s.i ? ["em", {}, s.t] : s.t))]) : [["p", { class: "folio-bib-empty" }, "Aún no hay fuentes citadas."]]),
    ];
  },
  renderText: ({ node }) => `${node.attrs.title}\n${segs(node.attrs.entries as string).map((e) => e.map((s) => s.t).join("")).join("\n")}`,
});

/** Para exportar: la bibliografía pasa a su título y sus párrafos (con sangría francesa). */
export function flattenBibliography(html: string): string {
  if (!html.includes("data-bibliography")) return html;
  const root = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html").body;
  for (const div of Array.from(root.querySelectorAll("[data-bibliography]"))) {
    div.querySelectorAll("p.folio-bib-entry").forEach((p) => p.setAttribute("style", "margin-left: 36px; text-indent: -36px"));
    div.querySelectorAll("p.folio-bib-empty").forEach((p) => p.remove());
    div.replaceWith(...Array.from(div.childNodes));
  }
  return root.innerHTML;
}

/** Extensión que agrupa citas y bibliografía. */
export const CitationsKit = Extension.create<CitationOptions>({
  name: "citationsKit",
  addOptions: () => ({ context: () => ({ sources: [], style: "apa" as CiteStyle }), onEdit: () => {} }),
  addExtensions() { return [Citation.configure(this.options), Bibliography]; },
});
