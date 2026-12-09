import { mergeAttributes, Node } from "@tiptap/core";
import DOMPurify from "dompurify";
import { buildSnapshot, sourceEntry, type EmbedKind, type EmbedRef, type EmbedSnapshot } from "@/suite/embeds";
import { onRegistryChange, openPath } from "@/suite/storage/registry";

import { tt } from "@/suite/i18n";
/**
 * Incrustación viva de otra app de la suite (dibujo de Vector o escena de Guion).
 * En el HTML es un `<figure data-suite-embed>` con la instantánea dentro; en el editor, una vista
 * con su origen, «Abrir», «Actualizar» y «Fijar» (deja de seguir los cambios del original).
 */
declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    suiteEmbed: {
      insertSuiteEmbed: (ref: EmbedRef, snap: EmbedSnapshot) => ReturnType;
    };
  }
}

const LABEL: Record<EmbedKind, string> = { vector: "Vector", guion: "Guion" };

/** Solo HTML sencillo: párrafos de guion con su estilo e imágenes en data URL (SVG o mapa de bits). */
export function cleanEmbedHtml(html: string) {
  const clean = DOMPurify.sanitize(html, { USE_PROFILES: { html: true }, ADD_ATTR: ["style", "data-script"], FORBID_TAGS: ["style", "form", "input", "button", "iframe"] });
  const doc = new DOMParser().parseFromString(`<body>${clean}</body>`, "text/html");
  doc.querySelectorAll("img").forEach((img) => {
    if (!/^data:image\/(svg\+xml;charset=utf-8,|(png|jpeg|gif|webp);base64,)/i.test(img.getAttribute("src") ?? "")) img.remove();
  });
  return doc.body.innerHTML;
}

const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};

export const SuiteEmbed = Node.create({
  name: "suiteEmbed",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    const data = (name: string, fallback: unknown = "") => ({
      default: fallback,
      parseHTML: (el: HTMLElement) => el.getAttribute(`data-${name}`) ?? fallback,
      renderHTML: () => ({}),
    });
    return {
      kind: { default: "vector", parseHTML: (el: HTMLElement) => (el.getAttribute("data-suite-embed") === "guion" ? "guion" : "vector"), renderHTML: () => ({}) },
      docId: data("doc"),
      part: data("part"),
      title: data("title"),
      updatedAt: data("updated"),
      live: { default: true, parseHTML: (el: HTMLElement) => el.getAttribute("data-live") !== "false", renderHTML: () => ({}) },
      html: { default: "", parseHTML: (el: HTMLElement) => cleanEmbedHtml(el.innerHTML), renderHTML: () => ({}) },
    };
  },

  parseHTML() {
    return [{ tag: "figure[data-suite-embed]", priority: 60 }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const a = node.attrs;
    const el = document.createElement("figure");
    const attrs = mergeAttributes(HTMLAttributes, {
      "data-suite-embed": a.kind, "data-doc": a.docId, "data-part": a.part, "data-title": a.title,
      "data-updated": a.updatedAt, "data-live": a.live ? "true" : "false", class: `folio-embed is-${a.kind}`,
    });
    for (const [k, v] of Object.entries(attrs)) if (v != null && v !== "") el.setAttribute(k, String(v));
    el.innerHTML = cleanEmbedHtml(a.html);
    return el;
  },

  renderText({ node }) {
    return `[${LABEL[node.attrs.kind as EmbedKind]}: ${node.attrs.title}]`;
  },

  addCommands() {
    return {
      // Siempre a nivel de documento (tras el bloque actual, fuera de listas y tablas): así se
      // exporta como un bloque propio en PDF, Word y ODT.
      insertSuiteEmbed: (ref, snap) => ({ state, commands }) => {
        const { $from } = state.selection;
        const pos = $from.depth > 0 ? $from.after(1) : $from.pos;
        return commands.insertContentAt(pos, { type: this.name, attrs: { ...ref, ...snap, live: true } });
      },
    };
  },

  addNodeView() {
    return ({ node: initial, editor, getPos }) => {
      let node = initial;
      const dom = document.createElement("figure");
      dom.className = `folio-embed is-${node.attrs.kind}`;
      dom.contentEditable = "false";
      const bar = document.createElement("figcaption");
      bar.className = "folio-embed-bar";
      const label = document.createElement("span");
      label.className = "folio-embed-label";
      const status = document.createElement("span");
      status.className = "folio-embed-status";
      const button = (text: string, title: string, run: () => void) => {
        const b = document.createElement("button");
        b.type = "button"; b.textContent = text; b.title = title;
        b.addEventListener("mousedown", (e) => e.preventDefault());
        b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); run(); });
        return b;
      };
      const open = button(tt("Abrir"), tt("Abrir el original en su app"), () => window.open(openPath(node.attrs.kind, node.attrs.docId), "_blank"));
      const refreshBtn = button(tt("Actualizar"), tt("Traer ahora la versión guardada del original"), () => void refresh(true));
      const pin = button("", "", () => setAttrs({ live: !node.attrs.live }));
      bar.append(label, status, refreshBtn, pin, open);
      const body = document.createElement("div");
      body.className = "folio-embed-body";
      dom.append(bar, body);

      let shownHtml = "";
      const paint = () => {
        const a = node.attrs;
        label.textContent = `${LABEL[a.kind as EmbedKind]} · ${a.title || tt("Sin título")}`;
        pin.textContent = a.live ? tt("Fijar") : tt("Seguir cambios");
        pin.title = a.live ? tt("Dejar de actualizar con los cambios del original") : tt("Volver a actualizar con los cambios del original");
        dom.classList.toggle("is-pinned", !a.live);
        if (!status.dataset.missing) status.textContent = a.live ? `En vivo · ${when(a.updatedAt)}` : `Fijado · ${when(a.updatedAt)}`;
        if (a.html !== shownHtml) { shownHtml = a.html; body.innerHTML = cleanEmbedHtml(a.html); }
      };

      const setAttrs = (patch: Record<string, unknown>) => {
        const pos = typeof getPos === "function" ? getPos() : undefined;
        if (pos == null) return;
        const current = editor.state.doc.nodeAt(pos);
        if (!current || current.type.name !== "suiteEmbed" || current.attrs.docId !== node.attrs.docId) return;
        const tr = editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, ...patch });
        // Renovar la instantánea no es una edición del usuario: ni deshacer ni control de cambios.
        if ("html" in patch) tr.setMeta("addToHistory", false).setMeta("folioTrackSkip", true);
        editor.view.dispatch(tr);
      };

      let busy = false;
      const refresh = async (force = false) => {
        if (busy || (!force && !node.attrs.live)) return;
        busy = true;
        try {
          const ref: EmbedRef = { kind: node.attrs.kind, docId: node.attrs.docId, part: node.attrs.part };
          const entry = await sourceEntry(ref.kind, ref.docId);
          if (!entry) { status.dataset.missing = "1"; status.textContent = "Original no disponible en este navegador"; dom.classList.add("is-missing"); return; }
          delete status.dataset.missing; dom.classList.remove("is-missing");
          if (!force && entry.updatedAt === node.attrs.updatedAt) { paint(); return; }
          const snap = await buildSnapshot(ref, entry.updatedAt);
          if (!snap) { status.dataset.missing = "1"; status.textContent = ref.kind === "guion" ? tt("La escena ya no existe en el guion") : tt("La mesa ya no existe en el dibujo"); return; }
          if (snap.html !== node.attrs.html || snap.title !== node.attrs.title || snap.updatedAt !== node.attrs.updatedAt) setAttrs({ ...snap });
        } catch { /* sin acceso al almacén: se queda la instantánea */ } finally { busy = false; }
      };

      paint();
      const off = onRegistryChange(() => void refresh());
      void refresh();

      return {
        dom,
        update(next) {
          if (next.type !== node.type) return false;
          const relive = next.attrs.live && !node.attrs.live;
          node = next;
          paint();
          if (relive) void refresh();
          return true;
        },
        stopEvent: (e) => !!(e.target as HTMLElement).closest?.(".folio-embed-bar button"),
        ignoreMutation: () => true,
        destroy: off,
      };
    };
  },
});
