/**
 * Vínculos vivos de Clara con otras apps de Gremio:
 * - gráficos de Cajal (los datos se recalculan cuando se guarda el libro);
 * - mesas de trabajo de Gaudí y guiones o escenas de Lope (instantánea en HTML).
 * Cada elemento guarda una copia propia, de modo que se ve aunque el original no esté.
 */
import { tt } from "@/suite/i18n";
import { listEntries } from "@/suite/storage/registry";
import { buildSnapshot, embeddableEntries, embedParts, type EmbedKind } from "@/suite/embeds";
import type { ChartEl, ChartKind, ChartSource, Deck, El, EmbedEl } from "./model";

export type CajalChart = { doc: string; book: string; updatedAt: string; sheet: number; sheetName: string; chart: string; label: string; type: string };

const KIND: Record<string, ChartKind> = { column: "bar", bar: "bar", line: "line", area: "line", pie: "pie" };

async function cajal() {
  const [{ store }, { Calc }, { chartData }] = await Promise.all([import("@/apps/hojas/lib/store"), import("@/apps/hojas/lib/formula"), import("@/apps/hojas/lib/chart")]);
  return { store, Calc, chartData };
}

/** Gráficos de todos los libros de Cajal guardados en este navegador. */
export async function listCajalCharts(): Promise<CajalChart[]> {
  const { store } = await cajal();
  const out: CajalChart[] = [];
  for (const e of await store.list()) {
    const b = await store.get(e.id);
    if (!b) continue;
    b.sheets.forEach((s, si) => (s.charts ?? []).forEach((c) => out.push({ doc: b.id, book: b.title, updatedAt: e.updatedAt, sheet: si, sheetName: s.name, chart: c.id, label: c.title || tt("Gráfico ({0})", c.range), type: c.type })));
  }
  return out;
}

/** Datos actuales de un gráfico de Cajal, o null si ya no existe. */
export async function cajalChartData(src: ChartSource): Promise<Pick<ChartEl, "chart" | "labels" | "series" | "title"> & { book: string } | null> {
  const { store, Calc, chartData } = await cajal();
  const b = await store.get(src.doc);
  const sheet = b?.sheets[src.sheet];
  const c = sheet?.charts?.find((x) => x.id === src.chart);
  if (!b || !sheet || !c) return null;
  const d = chartData(c, sheet, src.sheet, new Calc(b));
  if (!d) return null;
  return { book: b.title, chart: KIND[c.type] ?? "bar", title: c.title, labels: d.categories, series: d.series.map((s) => ({ name: s.name, values: s.values.map((v) => v ?? 0) })) };
}

export { embeddableEntries, embedParts };
export type { EmbedKind };

/** Instantánea actual de una parte de Gaudí o Lope. */
export const embedSnapshot = (app: EmbedKind, doc: string, part: string) => buildSnapshot({ kind: app, docId: doc, part });

/** Fecha de la última versión guardada del original. */
async function stamps() {
  const m = new Map<string, string>();
  for (const e of await listEntries()) m.set(`${e.kind}:${e.id}`, e.updatedAt);
  return m;
}

/** Actualiza un elemento vinculado. Devuelve el elemento nuevo, el mismo si no cambió, o null si el original ya no existe. */
export async function refreshEl(e: El, force = false, known?: Map<string, string>): Promise<El | null> {
  const st = known ?? (await stamps());
  if (e.kind === "chart" && e.source) {
    const at = st.get(`hojas:${e.source.doc}`);
    if (!at) return null;
    if (!force && (e.source.pinned || e.source.updatedAt === at)) return e;
    const d = await cajalChartData(e.source);
    if (!d) return null;
    return { ...e, labels: d.labels, series: d.series, title: e.title ?? d.title, source: { ...e.source, title: d.book, updatedAt: at } };
  }
  if (e.kind === "embed") {
    const at = st.get(`${e.app}:${e.doc}`);
    if (!at) return null;
    if (!force && (e.pinned || e.updatedAt === at)) return e;
    const s = await embedSnapshot(e.app, e.doc, e.part);
    if (!s) return null;
    return { ...e, title: s.title, html: s.html, updatedAt: at } as EmbedEl;
  }
  return e;
}

/** Renueva todos los vínculos no fijados. Devuelve la presentación nueva o null si no hay cambios. */
export async function refreshDeck(d: Deck): Promise<Deck | null> {
  const st = await stamps();
  let changed = false;
  const fix = async (els: El[]) => Promise.all(els.map(async (e) => {
    if (!(e.kind === "chart" && e.source) && e.kind !== "embed") return e;
    const n = await refreshEl(e, false, st);
    if (n && n !== e) { changed = true; return n; }
    return e;
  }));
  const slides = await Promise.all(d.slides.map(async (s) => ({ ...s, els: await fix(s.els) })));
  return changed ? { ...d, slides } : null;
}

/** ¿El original de este elemento sigue en este navegador? */
export async function linkAlive(e: El) {
  const st = await stamps();
  if (e.kind === "chart" && e.source) return st.has(`hojas:${e.source.doc}`);
  if (e.kind === "embed") return st.has(`${e.app}:${e.doc}`);
  return true;
}
