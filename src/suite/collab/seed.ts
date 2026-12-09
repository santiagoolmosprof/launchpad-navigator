import type { Node as PMNode, Schema } from "@tiptap/pm/model";
import { DOMParser as PMDOMParser } from "@tiptap/pm/model";
import { updateYFragment } from "@tiptap/y-tiptap";
import type * as Y from "yjs";

export const SEED_ORIGIN = "atelier-seed";

/** Escribe un documento de ProseMirror en el fragmento de Yjs (solo lo que cambia). */
export function writeFragment(ydoc: Y.Doc, node: PMNode, field = "default") {
  const fragment = ydoc.getXmlFragment(field);
  ydoc.transact(() => updateYFragment(ydoc, fragment, node, { mapping: new Map(), isOMark: new Map() }), SEED_ORIGIN);
}

export function htmlToNode(schema: Schema, html: string): PMNode {
  const body = new window.DOMParser().parseFromString(`<body>${html || "<p></p>"}</body>`, "text/html").body;
  return PMDOMParser.fromSchema(schema).parse(body);
}
