/** Insertar contenido vivo de otras apps de Gremio: gráficos de Cajal, dibujos de Gaudí y guiones de Lope. */
import { useEffect, useState } from "react";
import { tt } from "@/suite/i18n";
import type { SuiteEntry } from "@/suite/storage/registry";
import { embeddableEntries, embedParts, embedSnapshot, listCajalCharts, type CajalChart, type EmbedKind } from "../lib/links";
import { cajalChartData } from "../lib/links";
import type { ChartEl, EmbedEl } from "../lib/model";

type Tab = "cajal" | "vector" | "guion";
type Out = Omit<ChartEl, "id" | "x" | "y" | "w" | "h"> | (Omit<EmbedEl, "id" | "x" | "y" | "w" | "h"> & { ratio: number });

const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(document.documentElement.lang || undefined, { day: "numeric", month: "short" }); };

export function LinkPicker({ onPick, onClose, initial = "cajal" }: { onPick: (o: Out) => void; onClose: () => void; initial?: Tab }) {
  const [tab, setTab] = useState<Tab>(initial);
  const [charts, setCharts] = useState<CajalChart[] | null>(null);
  const [docs, setDocs] = useState<SuiteEntry[] | null>(null);
  const [doc, setDoc] = useState<SuiteEntry | null>(null);
  const [parts, setParts] = useState<{ id: string; label: string; hint?: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void listCajalCharts().then(setCharts); void embeddableEntries().then(setDocs); }, []);
  useEffect(() => { setParts(null); if (doc) void embedParts(doc.kind as EmbedKind, doc.id).then(setParts); }, [doc]);
  useEffect(() => { setDoc(null); }, [tab]);

  const pickChart = async (c: CajalChart) => {
    setBusy(true);
    const d = await cajalChartData({ doc: c.doc, sheet: c.sheet, chart: c.chart });
    setBusy(false);
    if (!d) return;
    onPick({ kind: "chart", chart: d.chart, labels: d.labels, series: d.series, title: d.title, legend: d.series.length > 1, source: { doc: c.doc, sheet: c.sheet, chart: c.chart, title: c.book, updatedAt: c.updatedAt } });
  };
  const pickPart = async (part: string) => {
    if (!doc) return;
    setBusy(true);
    const s = await embedSnapshot(doc.kind as EmbedKind, doc.id, part);
    setBusy(false);
    if (!s) return;
    const m = /width="(\d+)" height="(\d+)"/.exec(s.html);
    const ratio = m ? Number(m[1]) / Math.max(1, Number(m[2])) : doc.kind === "guion" ? 0.75 : 1;
    onPick({ kind: "embed", app: doc.kind as EmbedKind, doc: doc.id, part, title: s.title, html: s.html, updatedAt: doc.updatedAt, ratio });
  };

  const list = (docs ?? []).filter((d) => d.kind === tab);
  return (
    <div className="cl-modal-back" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cl-modal cl-link-dlg" role="dialog" aria-label={tt("Contenido de Gremio")} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
        <header><h2>{tt("Contenido vivo de Gremio")}</h2><button type="button" className="cl-x" onClick={onClose} aria-label={tt("Cerrar")}>×</button></header>
        <div className="cl-tabs" role="tablist">
          {([["cajal", tt("Gráficos de Cajal")], ["vector", tt("Dibujos de Gaudí")], ["guion", tt("Guiones de Lope")]] as const).map(([id, l]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "is-on" : ""} onClick={() => setTab(id)}>{l}</button>
          ))}
        </div>
        <div className="cl-link-list" aria-busy={busy}>
          {tab === "cajal" && (charts === null ? <p className="cl-hint">{tt("Cargando…")}</p> : !charts.length ? <p className="cl-hint">{tt("No hay gráficos en tus libros de Cajal. Crea uno en Cajal (Insertar › Gráfico) y vuelve aquí.")}</p> :
            charts.map((c) => (
              <button key={c.doc + c.chart} type="button" className="cl-link-row" disabled={busy} onClick={() => void pickChart(c)}>
                <strong>{c.label}</strong><span>{c.book} · {c.sheetName} · {when(c.updatedAt)}</span>
              </button>
            )))}
          {tab !== "cajal" && !doc && (docs === null ? <p className="cl-hint">{tt("Cargando…")}</p> : !list.length ? <p className="cl-hint">{tab === "vector" ? tt("No hay dibujos de Gaudí guardados en este navegador.") : tt("No hay guiones de Lope guardados en este navegador.")}</p> :
            list.map((d) => (
              <button key={d.id} type="button" className="cl-link-row" onClick={() => setDoc(d)}>
                <strong>{d.title || tt("Sin título")}</strong><span>{when(d.updatedAt)}</span>
              </button>
            )))}
          {tab !== "cajal" && doc && <>
            <button type="button" className="cl-link-back" onClick={() => setDoc(null)}>← {doc.title || tt("Sin título")}</button>
            {parts === null ? <p className="cl-hint">{tt("Cargando…")}</p> : !parts.length ? <p className="cl-hint">{tt("Este documento no tiene nada que incrustar.")}</p> :
              parts.map((p) => (
                <button key={p.id || "all"} type="button" className="cl-link-row" disabled={busy} onClick={() => void pickPart(p.id)}>
                  <strong>{p.label}</strong>{p.hint && <span>{p.hint}</span>}
                </button>
              ))}
          </>}
        </div>
        <p className="cl-hint">{tt("Se actualiza solo cuando guardas el original. Puedes fijarlo para que no cambie.")}</p>
      </div>
    </div>
  );
}
