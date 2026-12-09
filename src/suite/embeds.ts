import { get as idbGet } from "idb-keyval";
import { scriptBlocksToHtml } from "./bridges/script-html";
import { docStore, listEntries, type SuiteEntry } from "./storage/registry";
import type { ScreenplayDocument } from "@/apps/guion/lib/types";
import type { Doc as VectorDoc } from "@/apps/vector/editor/types";

import { tt } from "@/suite/i18n";
/**
 * Incrustaciones vivas: un dibujo de Vector (una mesa de trabajo) o un guion de Guion (completo o
 * una escena) dentro de un documento de Folio.
 *
 * El nodo guarda una instantánea en HTML, de modo que el documento se ve, se imprime y se exporta
 * aunque el original no esté en este navegador. Cuando la app de origen guarda, el registro común
 * avisa (también entre pestañas) y la instantánea se renueva.
 */
export type EmbedKind = "vector" | "guion";
export interface EmbedRef { kind: EmbedKind; docId: string; part: string }
export interface EmbedSnapshot { title: string; html: string; updatedAt: string }
export interface EmbedPart { id: string; label: string; hint?: string }

const guionStore = docStore<ScreenplayDocument>("guion");
const vectorDoc = async (id: string) => ((await idbGet(`vector:doc:${id}`)) as VectorDoc | undefined) ?? null;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Documentos de la suite que se pueden incrustar, los más recientes primero. */
export async function embeddableEntries(): Promise<SuiteEntry[]> {
  return (await listEntries()).filter((e) => e.kind === "vector" || e.kind === "guion");
}

export async function sourceEntry(kind: EmbedKind, docId: string) {
  return (await listEntries(kind)).find((e) => e.id === docId) ?? null;
}

/** Partes que se pueden elegir: mesas de trabajo de Vector, o el guion completo y sus escenas. */
export async function embedParts(kind: EmbedKind, docId: string): Promise<EmbedPart[]> {
  if (kind === "vector") {
    const d = await vectorDoc(docId);
    return d ? d.artboards.map((a) => ({ id: a.id, label: a.name, hint: `${Math.round(a.w)} × ${Math.round(a.h)}` })) : [];
  }
  const d = await guionStore.get(docId);
  if (!d) return [];
  const { deriveScenes } = await import("@/apps/guion/lib/utils");
  return [{ id: "", label: tt("Guion completo") }, ...deriveScenes(d).map((s) => ({ id: s.id, label: `${s.number}. ${s.heading.text}`, hint: s.pageLabel ? tt("pág. {0}", s.pageLabel) : undefined }))];
}

/** Genera la instantánea actual de la parte incrustada, o null si el original ya no existe. */
export async function buildSnapshot(ref: EmbedRef, updatedAt?: string): Promise<EmbedSnapshot | null> {
  const stamp = updatedAt ?? (await sourceEntry(ref.kind, ref.docId))?.updatedAt ?? new Date().toISOString();
  if (ref.kind === "vector") {
    const d = await vectorDoc(ref.docId);
    const ab = d && (d.artboards.find((a) => a.id === ref.part) ?? d.artboards[0]);
    if (!d || !ab) return null;
    const { exportSVGString } = await import("@/apps/vector/editor/io");
    const svg = await exportSVGString(d, ab, null);
    const title = d.artboards.length > 1 ? `${d.name} · ${ab.name}` : d.name;
    return { title, updatedAt: stamp, html: `<img src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}" alt="${esc(title)}" width="${Math.round(ab.w)}" height="${Math.round(ab.h)}">` };
  }
  const d = await guionStore.get(ref.docId);
  if (!d) return null;
  const { deriveScenes } = await import("@/apps/guion/lib/utils");
  if (!ref.part) return { title: d.title, updatedAt: stamp, html: scriptBlocksToHtml(d.blocks, { inlineStyles: true }) };
  const scene = deriveScenes(d).find((s) => s.id === ref.part);
  if (!scene) return null;
  return { title: tt("{0} · Escena {1}", d.title, scene.number), updatedAt: stamp, html: scriptBlocksToHtml(scene.blocks, { inlineStyles: true }) };
}

/** SVG en data URL → PNG (los exportadores de PDF y Word no admiten SVG). */
export async function svgToPng(src: string, width: number, height: number): Promise<string> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const scale = Math.min(2, 2400 / Math.max(width, height, 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}

/**
 * Prepara el HTML para exportar: cada incrustación se sustituye por su contenido y los dibujos
 * SVG pasan a PNG.
 */
export async function flattenEmbeds(html: string, rasterize = true): Promise<string> {
  if (!html.includes("data-suite-embed")) return html;
  const root = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html").body;
  for (const fig of Array.from(root.querySelectorAll("[data-suite-embed]"))) {
    if (rasterize) {
      for (const img of Array.from(fig.querySelectorAll("img"))) {
        const src = img.getAttribute("src") ?? "";
        if (!src.startsWith("data:image/svg")) continue;
        try { img.setAttribute("src", await svgToPng(src, Number(img.getAttribute("width")) || 800, Number(img.getAttribute("height")) || 600)); } catch { /* se deja el SVG */ }
      }
    }
    fig.replaceWith(...Array.from(fig.childNodes));
  }
  return root.innerHTML;
}
