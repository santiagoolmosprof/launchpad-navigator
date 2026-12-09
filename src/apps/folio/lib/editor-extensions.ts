import type { EditorState, Transaction } from "@tiptap/pm/state";
import { MathBlock, MathInline, type MathEdit } from "./math";
import { CitationsKit, type CitationContext, type CitationEdit } from "./citation-nodes";
import { MergeField } from "./merge";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Extension } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import { TextStyle } from "@tiptap/extension-text-style";
import FontFamily from "@tiptap/extension-font-family";
import { Color } from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import Link from "@tiptap/extension-link";
import { Table } from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableHeader from "@tiptap/extension-table-header";
import TableCell from "@tiptap/extension-table-cell";
import Image from "@tiptap/extension-image";
import CharacterCount from "@tiptap/extension-character-count";
import { SCRIPT_TYPES } from "@/suite/bridges/script-html";
import { Footnote, PageBreak, Pagination, TableOfContents } from "./pagination";
import { SuiteEmbed } from "./embed";
import { NamedStyles } from "./styles";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    fontSize: {
      setFontSize: (size: string) => ReturnType;
      unsetFontSize: () => ReturnType;
    };
    indent: {
      increaseIndent: () => ReturnType;
      decreaseIndent: () => ReturnType;
    };
    lineHeight: {
      setLineHeight: (lineHeight: string) => ReturnType;
      unsetLineHeight: () => ReturnType;
    };
  }
}

export const FontSize = Extension.create({
  name: "fontSize",
  addOptions() {
    return { types: ["textStyle"] };
  },
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element) => element.style.fontSize || null,
            renderHTML: (attributes) => {
              if (!attributes["fontSize"]) return {};
              return { style: `font-size: ${attributes["fontSize"]}` };
            },
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setFontSize:
        (size: string) =>
        ({ chain }) =>
          chain().setMark("textStyle", { fontSize: size }).run(),
      unsetFontSize:
        () =>
        ({ chain }) =>
          chain().setMark("textStyle", { fontSize: null }).removeEmptyTextStyle().run(),
    };
  },
});

export const Indent = Extension.create({
  name: "indent",
  addOptions() {
    return { types: ["paragraph", "heading"], min: 0, max: 6 };
  },
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          indent: {
            default: 0,
            parseHTML: (element) => {
              const raw = element.style.marginLeft;
              if (!raw) return 0;
              const px = parseInt(raw, 10);
              return Number.isFinite(px) ? Math.min(6, Math.max(0, Math.round(px / 32))) : 0;
            },
            renderHTML: (attributes) => {
              const level = Number(attributes["indent"] ?? 0);
              if (!level) return {};
              return { style: `margin-left: ${level * 32}px` };
            },
          },
        },
      },
    ];
  },
  addCommands() {
    const updateIndent =
      (delta: number) =>
      ({ tr, state, dispatch }: { tr: Transaction; state: EditorState; dispatch?: (tr: Transaction) => void }) => {
        const { selection } = state;
        let changed = false;
        state.doc.nodesBetween(selection.from, selection.to, (node: PMNode, pos: number) => {
          if (this.options.types.includes(node.type.name)) {
            const current = Number(node.attrs["indent"] ?? 0);
            const next = Math.min(this.options.max, Math.max(this.options.min, current + delta));
            if (next !== current) {
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
              changed = true;
            }
          }
        });
        if (changed && dispatch) dispatch(tr);
        return changed;
      };
    return {
      increaseIndent: () => updateIndent(1),
      decreaseIndent: () => updateIndent(-1),
    };
  },
});

export const LineHeight = Extension.create({
  name: "lineHeight",
  addOptions() {
    return { types: ["paragraph", "heading"] };
  },
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (element) => element.style.lineHeight || null,
            renderHTML: (attributes) => {
              if (!attributes["lineHeight"]) return {};
              return { style: `line-height: ${attributes["lineHeight"]}` };
            },
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setLineHeight:
        (lineHeight: string) =>
        ({ tr, state, dispatch }) => {
          const { selection } = state;
          let changed = false;
          state.doc.nodesBetween(selection.from, selection.to, (node, pos) => {
            if (this.options.types.includes(node.type.name)) {
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, lineHeight });
              changed = true;
            }
          });
          if (changed && dispatch) dispatch(tr);
          return changed;
        },
      unsetLineHeight:
        () =>
        ({ tr, state, dispatch }) => {
          const { selection } = state;
          let changed = false;
          state.doc.nodesBetween(selection.from, selection.to, (node, pos) => {
            if (this.options.types.includes(node.type.name)) {
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, lineHeight: null });
              changed = true;
            }
          });
          if (changed && dispatch) dispatch(tr);
          return changed;
        },
    };
  },
});

/**
 * Elementos de guion dentro de Folio (guiones enviados desde Guion o pegados): el párrafo
 * recuerda su tipo en `data-script` y Folio lo maqueta con el formato estándar de guion.
 */
export const ScriptParagraph = Extension.create({
  name: "scriptParagraph",
  addGlobalAttributes() {
    return [{
      types: ["paragraph"],
      attributes: {
        script: {
          default: null,
          parseHTML: (el) => {
            const v = el.getAttribute("data-script");
            return v && SCRIPT_TYPES.has(v) ? v : null;
          },
          renderHTML: (a) => (a["script"] ? { "data-script": a["script"], class: `folio-script folio-script-${a["script"]}` } : {}),
        },
      },
    }];
  },
});

/** `collab`: el documento está compartido (Yjs lleva su propio deshacer). */
/** Enlaces del editor con la app (diálogos de ecuaciones y citas, fuentes del documento). */
export interface FolioHooks {
  onMathEdit?: (e: MathEdit) => void;
  onCitationEdit?: (e: CitationEdit) => void;
  citationContext?: () => CitationContext;
}

export function createFolioExtensions({ collab = false, hooks = {} }: { collab?: boolean; hooks?: FolioHooks } = {}) {
  return [
    StarterKit.configure({
      ...(collab ? { undoRedo: false as const } : {}),
      heading: { levels: [1, 2, 3] },
      link: false,
      underline: false,
    }),
    Underline,
    TextStyle,
    FontFamily,
    FontSize,
    Color,
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({ types: ["heading", "paragraph"] }),
    Indent,
    LineHeight,
    Link.configure({
      openOnClick: false,
      autolink: true,
      HTMLAttributes: { rel: "noopener noreferrer", target: "_blank" },
    }),
    Table.configure({ resizable: true }),
    TableRow,
    TableHeader,
    TableCell,
    Image.configure({ allowBase64: true }),
    CharacterCount,
    ScriptParagraph,
    SuiteEmbed,
    MathInline.configure({ onEdit: (e) => hooks.onMathEdit?.(e) }),
    MathBlock.configure({ onEdit: (e) => hooks.onMathEdit?.(e) }),
    CitationsKit.configure({ context: () => hooks.citationContext?.() ?? { sources: [], style: "apa" }, onEdit: (e) => hooks.onCitationEdit?.(e) }),
    MergeField,
    PageBreak,
    TableOfContents,
    Footnote,
    Pagination,
    NamedStyles,
  ];
}