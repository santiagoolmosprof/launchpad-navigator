import { createElement } from "react";
import * as A from "./actions";
import { localBounds, transformRect, unionRects } from "./geom";
import { importSVG } from "./io";
import { ArtNode } from "./render";
import { uid } from "./ops";
import { ed, useEd } from "./store";
import type { Node, SymbolDef } from "./types";

import { tt } from "@/suite/i18n";
/**
 * Portapapeles del sistema. Al copiar se escribe un SVG normal (lo entienden Figma, Illustrator,
 * navegadores…) que además lleva incrustados los objetos de Vector en <metadata>, para pegarlos
 * sin pérdidas en otra pestaña u otra app de la suite. Al pegar se acepta, por orden: objetos de
 * Vector, cualquier SVG y cualquier imagen PNG/JPEG.
 */
const META_ID = "vector-clipboard";

type ClipData = { nodes: Node[]; symbols?: SymbolDef[] };

function vectorNodesFrom(text: string): ClipData | null {
  if (!text.includes(META_ID)) return null;
  try {
    const doc = new DOMParser().parseFromString(text, "image/svg+xml");
    const raw = doc.getElementById(META_ID)?.textContent;
    const data = raw ? (JSON.parse(raw) as Node[] | ClipData) : null;
    const clip = Array.isArray(data) ? { nodes: data } : data;
    return clip && Array.isArray(clip.nodes) && clip.nodes.length ? clip : null;
  } catch {
    return null;
  }
}

/** Definiciones de símbolos que usan los nodos (incluidas las anidadas). */
function usedSymbols(nodes: Node[]): SymbolDef[] {
  const all = ed().doc.symbols ?? [];
  const out = new Map<string, SymbolDef>();
  const rec = (n: Node) => {
    if (n.type === "group") n.children.forEach(rec);
    if (n.type === "symbol" && !out.has(n.ref)) { const d = all.find((s) => s.id === n.ref); if (d) { out.set(d.id, d); d.children.forEach(rec); } }
  };
  nodes.forEach(rec);
  return [...out.values()];
}

const looksLikeSVG = (t: string) => /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(t);

/** Pega texto del portapapeles. Devuelve false si no era nada que Vector entienda. */
export async function pasteText(text: string, inPlace: boolean): Promise<boolean> {
  const clip = vectorNodesFrom(text);
  if (clip) {
    const have = new Set((ed().doc.symbols ?? []).map((s) => s.id));
    const missing = (clip.symbols ?? []).filter((s) => !have.has(s.id));
    if (missing.length) ed().commit("Pegar símbolos", (d) => { (d.symbols ??= []).push(...(missing as never[])); });
    useEd.setState({ clipboard: clip.nodes });
    A.paste(inPlace);
    return true;
  }
  if (!looksLikeSVG(text)) return false;
  const { node, warnings } = await importSVG(text);
  if (!node) { ed().notify(tt("El SVG pegado no contiene elementos compatibles."), "error"); return true; }
  node.name = "SVG pegado";
  const d = ed().doc;
  const ab = d.artboards.find((a) => a.id === d.activeArtboard)!;
  node.m = [node.m[0], node.m[1], node.m[2], node.m[3], node.m[4] + ab.x, node.m[5] + ab.y];
  if (A.insertNode(node, "Pegar SVG")) ed().notify(warnings.length ? tt("SVG pegado. {0}", warnings.join(" ")) : tt("SVG pegado como grupo editable."));
  return true;
}

// renderToStaticMarkup se carga de forma diferida y se precarga: el evento copy solo admite
// escritura síncrona, así que el SVG tiene que poder generarse al instante.
let serverMod: typeof import("react-dom/server") | null = null;
function preloadClipboard() {
  if (!serverMod) void import("react-dom/server").then((m) => { serverMod = m; });
}

/** SVG de los objetos copiados, con los datos de Vector en <metadata>. */
function nodesToSVG(nodes: Node[]): string | null {
  if (!serverMod) return null;
  const b = unionRects(nodes.map((n) => { const lb = localBounds(n); return lb && transformRect(n.m, lb); })) ?? { x: 0, y: 0, w: 1, h: 1 };
  const pad = Math.max(0, ...nodes.map((n) => ("style" in n ? n.style.strokeWidth : 0))) / 2 + 1;
  const vb = { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
  const el = createElement(
    "svg",
    { xmlns: "http://www.w3.org/2000/svg", width: +vb.w.toFixed(2), height: +vb.h.toFixed(2), viewBox: `${vb.x} ${vb.y} ${vb.w} ${vb.h}` },
    createElement("metadata", { id: META_ID }, JSON.stringify({ nodes, symbols: usedSymbols(nodes) })),
    ...nodes.map((n) => createElement(ArtNode, { key: n.id, node: n, ctx: { outline: false, interactive: false, zoom: 1 } })),
  );
  return serverMod.renderToStaticMarkup(el).replace(/ data-[a-z-]+="[^"]*"/g, "");
}

const isEditable = (t: EventTarget | null) => t instanceof Element && !!t.closest("input, textarea, select, [contenteditable=true]");

/**
 * Conecta copiar, cortar y pegar del sistema. `placeImage` coloca un archivo de imagen.
 * Devuelve la función para desconectarlo.
 */
export function installClipboard(placeImage: (f: File) => void) {
  preloadClipboard();
  let shiftDown = false;
  const onKey = (e: KeyboardEvent) => { shiftDown = e.shiftKey; };
  const onCopy = (e: ClipboardEvent, cut: boolean) => {
    if (isEditable(e.target) || !ed().selection.length) return;
    A.copySel();
    const svg = nodesToSVG(ed().clipboard);
    if (svg && e.clipboardData) {
      e.preventDefault();
      e.clipboardData.setData("text/plain", svg);
      e.clipboardData.setData("image/svg+xml", svg);
    }
    if (cut) A.deleteSel();
  };
  const copy = (e: ClipboardEvent) => onCopy(e, false);
  const cut = (e: ClipboardEvent) => onCopy(e, true);
  const paste = (e: ClipboardEvent) => {
    if (isEditable(e.target)) return;
    const dt = e.clipboardData;
    if (!dt) return;
    e.preventDefault();
    const img = [...dt.files].find((f) => /^image\/(png|jpeg)$/.test(f.type));
    const text = dt.getData("image/svg+xml") || dt.getData("text/plain");
    void (async () => {
      if (text && (await pasteText(text, shiftDown))) return;
      if (img) return placeImage(img);
      if (text.trim()) return pastePlainText(text);
      if (ed().clipboard.length) A.paste(shiftDown);
    })();
  };
  window.addEventListener("keydown", onKey, true);
  document.addEventListener("copy", copy);
  document.addEventListener("cut", cut);
  document.addEventListener("paste", paste);
  return () => {
    window.removeEventListener("keydown", onKey, true);
    document.removeEventListener("copy", copy);
    document.removeEventListener("cut", cut);
    document.removeEventListener("paste", paste);
  };
}

/* ---------- Órdenes de menú (sin atajo de teclado) ---------- */
export function menuCopy() {
  if (!document.execCommand("copy")) A.copySel();
}
export function menuCut() {
  if (!document.execCommand("cut")) A.cutSel();
}
export async function menuPaste(inPlace = false) {
  try {
    const text = await navigator.clipboard.readText();
    if (text && (await pasteText(text, inPlace))) return;
    if (text.trim()) return pastePlainText(text);
  } catch {
    /* sin permiso para leer el portapapeles: se usa el interno */
  }
  A.paste(inPlace);
}

/** Texto normal (de un correo, una web…): se pega como objeto de texto, como en Illustrator. */
export function pastePlainText(text: string) {
  const st = ed();
  const d = st.doc;
  const ab = d.artboards.find((a) => a.id === d.activeArtboard)!;
  const fill = st.defaultStyle.fill.type === "none" ? { type: "solid" as const, color: "#1b1b1b" } : st.defaultStyle.fill;
  A.insertNode(
    {
      id: uid("t"), type: "text", name: text.trim().slice(0, 30), visible: true, locked: false, opacity: 1,
      m: [1, 0, 0, 1, ab.x + 40, ab.y + 40], text: text.replace(/\r\n?/g, "\n").slice(0, 5000), font: "IBM Plex Sans", size: 24, weight: 400,
      italic: false, lineHeight: 1.2, tracking: 0, align: "left", style: { ...st.defaultStyle, fill, stroke: { type: "none" } },
    },
    "Pegar texto",
  );
}
