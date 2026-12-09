import { mergeAttributes, Node } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";

import { tt } from "@/suite/i18n";
/**
 * Ecuaciones en LaTeX: en línea («$x^2$» dentro del párrafo) o en bloque (centradas y, si se quiere,
 * numeradas). En el HTML se guardan como `<span data-math="inline" data-latex>` y
 * `<div data-math="block" data-latex data-numbered>`; el dibujo (SVG de MathJax) se genera al
 * mostrarlas, así que el documento solo guarda el LaTeX.
 */
declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    math: {
      insertMath: (latex: string, display: boolean, numbered?: boolean) => ReturnType;
    };
  }
}

export type MathEdit = { pos: number; latex: string; display: boolean; numbered: boolean };
type Renderer = typeof import("./math-render");
let renderer: Renderer | null = null;
let loading: Promise<Renderer> | null = null;
/** Carga MathJax la primera vez que hace falta. */
export function loadMath(): Promise<Renderer> {
  if (renderer) return Promise.resolve(renderer);
  return (loading ??= import("./math-render").then((m) => (renderer = m)));
}

function paint(target: HTMLElement, latex: string, display: boolean) {
  const draw = (r: Renderer) => {
    try {
      const m = r.renderMath(latex || "\\square", display);
      target.innerHTML = m.svg;
      target.classList.remove("is-error");
      target.removeAttribute("title");
    } catch (e) {
      target.textContent = latex || tt("Ecuación vacía");
      target.classList.add("is-error");
      target.title = e instanceof Error ? e.message : String(e);
    }
  };
  if (renderer) draw(renderer);
  else { target.textContent = latex; void loadMath().then(draw); }
}

const latexAttr = { default: "", parseHTML: (el: HTMLElement) => el.getAttribute("data-latex") ?? el.textContent ?? "", renderHTML: (a: Record<string, unknown>) => ({ "data-latex": a.latex }) };

function view(display: boolean, onEdit: (e: MathEdit) => void) {
  return ({ node: initial, getPos, editor }: { node: PMNode; getPos: () => number | undefined; editor: { isEditable: boolean } }) => {
    let node = initial;
    const dom = document.createElement(display ? "div" : "span");
    dom.className = display ? "folio-math is-block" : "folio-math is-inline";
    dom.contentEditable = "false";
    const body = document.createElement("span");
    body.className = "folio-math-body";
    dom.append(body);
    const render = () => {
      dom.classList.toggle("is-numbered", !!node.attrs.numbered);
      dom.title = "Doble clic para editar la ecuación";
      paint(body, node.attrs.latex as string, display);
    };
    render();
    dom.addEventListener("dblclick", (e) => {
      e.preventDefault();
      const pos = getPos();
      if (pos != null && editor.isEditable) onEdit({ pos, latex: node.attrs.latex as string, display, numbered: !!node.attrs.numbered });
    });
    return {
      dom,
      update: (n: PMNode) => {
        if (n.type !== node.type) return false;
        const changed = n.attrs.latex !== node.attrs.latex || n.attrs.numbered !== node.attrs.numbered;
        node = n;
        if (changed) render();
        return true;
      },
      ignoreMutation: () => true,
      stopEvent: (e: Event) => e.type === "dblclick",
    };
  };
}

export interface MathOptions { onEdit: (e: MathEdit) => void }

export const MathInline = Node.create<MathOptions>({
  name: "mathInline",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addOptions: () => ({ onEdit: () => {} }),
  addAttributes: () => ({ latex: latexAttr }),
  parseHTML: () => [{ tag: "span[data-math='inline']", priority: 60 }],
  renderHTML: ({ node, HTMLAttributes }) => ["span", mergeAttributes(HTMLAttributes, { "data-math": "inline", class: "folio-math is-inline" }), node.attrs.latex as string],
  renderText: ({ node }) => `$${node.attrs.latex}$`,
  addNodeView() { return view(false, (e) => this.options.onEdit(e)) as never; },
  addCommands() {
    return {
      insertMath: (latex, display, numbered = false) => ({ state, commands }) => {
        if (!display) return commands.insertContent({ type: "mathInline", attrs: { latex } });
        const { $from } = state.selection;
        const pos = $from.depth > 0 ? $from.after(1) : $from.pos;
        return commands.insertContentAt(pos, { type: "mathBlock", attrs: { latex, numbered } });
      },
    };
  },
  addKeyboardShortcuts() {
    // Alt+= como en Word: abre el editor de ecuaciones en la posición del cursor.
    return { "Alt-=": () => { this.options.onEdit({ pos: -1, latex: "", display: false, numbered: false }); return true; } };
  },
});

export const MathBlock = Node.create<MathOptions>({
  name: "mathBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addOptions: () => ({ onEdit: () => {} }),
  addAttributes: () => ({
    latex: latexAttr,
    numbered: { default: false, parseHTML: (el: HTMLElement) => el.getAttribute("data-numbered") === "true", renderHTML: (a: Record<string, unknown>) => (a.numbered ? { "data-numbered": "true" } : {}) },
  }),
  parseHTML: () => [{ tag: "div[data-math='block']", priority: 60 }],
  renderHTML: ({ node, HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-math": "block", class: `folio-math is-block${node.attrs.numbered ? " is-numbered" : ""}` }), node.attrs.latex as string],
  renderText: ({ node }) => `$$${node.attrs.latex}$$`,
  addNodeView() { return view(true, (e) => this.options.onEdit(e)) as never; },
});

/** Cambia la ecuación de la posición `pos`. */
export function updateMathAt(editor: { state: { doc: PMNode; tr: import("@tiptap/pm/state").Transaction }; view: { dispatch: (tr: import("@tiptap/pm/state").Transaction) => void } }, pos: number, latex: string, numbered: boolean) {
  const node = editor.state.doc.nodeAt(pos);
  if (!node || (node.type.name !== "mathInline" && node.type.name !== "mathBlock")) return false;
  editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, latex, ...(node.type.name === "mathBlock" ? { numbered } : {}) }));
  return true;
}

/* ---------- Exportación ---------- */

const EX = 7.5; // px por ex con el texto a 11 pt

/**
 * Prepara el HTML para exportar: cada ecuación pasa a imagen (PNG, o SVG en Markdown) con su tamaño
 * real; las numeradas llevan su número a la derecha.
 */
export async function flattenMath(html: string, rasterize = true): Promise<string> {
  if (!html.includes("data-math")) return html;
  const { renderMath } = await loadMath();
  const { svgToPng } = await import("@/suite/embeds");
  const root = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html").body;
  let n = 0;
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("[data-math]"))) {
    const display = el.getAttribute("data-math") === "block";
    const latex = el.getAttribute("data-latex") ?? el.textContent ?? "";
    let img: HTMLImageElement | Text;
    try {
      const m = renderMath(latex, display);
      const w = Math.max(1, Math.round(m.width * EX)), h = Math.max(1, Math.round(m.height * EX));
      const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(m.svg.replace(/currentColor/g, "#111111"))}`;
      const src = rasterize ? await svgToPng(svgUrl, w * 3, h * 3) : svgUrl;
      img = root.ownerDocument.createElement("img");
      img.setAttribute("src", src);
      img.setAttribute("width", String(w)); img.setAttribute("height", String(h));
      img.setAttribute("alt", latex);
      img.setAttribute("data-inline", "true");
      img.setAttribute("data-valign", String(Math.round(m.valign * EX)));
    } catch {
      img = root.ownerDocument.createTextNode(latex);
    }
    if (display) {
      const p = root.ownerDocument.createElement("p");
      p.setAttribute("style", "text-align: center");
      p.append(img);
      if (el.getAttribute("data-numbered") === "true") p.append(root.ownerDocument.createTextNode(`    (${++n})`));
      el.replaceWith(p);
    } else el.replaceWith(img);
  }
  return root.innerHTML;
}
