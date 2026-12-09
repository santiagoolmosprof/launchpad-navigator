/** Panel lateral para editar el gráfico seleccionado. */
import { useEffect, useState } from "react";
import { AreaChart, BarChart3, BarChartHorizontal, LineChart, PieChart, Trash2, X } from "lucide-react";
import { SidePanel } from "@/suite/shell/AppShell";
import { tt } from "@/suite/i18n";
import { parseRange, rectAddr, type Chart, type ChartType } from "../lib/model";

const TYPES: { id: ChartType; label: string; icon: React.ReactNode }[] = [
  { id: "column", label: "Columnas", icon: <BarChart3 size={18} /> },
  { id: "bar", label: "Barras", icon: <BarChartHorizontal size={18} /> },
  { id: "line", label: "Líneas", icon: <LineChart size={18} /> },
  { id: "area", label: "Área", icon: <AreaChart size={18} /> },
  { id: "pie", label: "Circular", icon: <PieChart size={18} /> },
];

type Props = { chart: Chart; onChange: (c: Chart) => void; onDelete: () => void; onClose: () => void; selection: string };

export function ChartPanel({ chart, onChange, onDelete, onClose, selection }: Props) {
  const [range, setRange] = useState(chart.range);
  useEffect(() => setRange(chart.range), [chart.range, chart.id]);
  const bad = !parseRange(range);
  const set = (patch: Partial<Chart>) => onChange({ ...chart, ...patch });

  return (
    <SidePanel side="right" className="cj-chart-panel" title={tt("Gráfico")} actions={<button type="button" className="st-tool" title={tt("Cerrar")} aria-label={tt("Cerrar")} onClick={onClose}><X size={16} /></button>}>
      <div className="cj-panel">
        <div className="cj-panel-label">{tt("Tipo")}</div>
        <div className="cj-types" role="radiogroup" aria-label={tt("Tipo de gráfico")}>
          {TYPES.map((t) => (
            <button key={t.id} type="button" role="radio" aria-checked={chart.type === t.id} className={chart.type === t.id ? "is-on" : undefined} onClick={() => set({ type: t.id })}>
              {t.icon}<span>{tt(t.label)}</span>
            </button>
          ))}
        </div>

        <label className="st-field">{tt("Título")}
          <input className="st-input" value={chart.title ?? ""} placeholder={tt("Sin título")} onChange={(e) => set({ title: e.target.value || undefined })} />
        </label>

        <label className="st-field">{tt("Datos")}
          <input className="st-input" value={range} aria-invalid={bad} spellCheck={false}
            onChange={(e) => setRange(e.target.value.toUpperCase())}
            onBlur={() => { const r = parseRange(range); if (r) set({ range: rectAddr(r) }); else setRange(chart.range); }}
            onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
        </label>
        {selection !== chart.range && selection.includes(":") && (
          <button type="button" className="cj-link" onClick={() => set({ range: selection })}>{tt("Usar la selección ({0})", selection)}</button>
        )}

        <div className="cj-checks">
          {chart.type !== "pie" && <label><input type="checkbox" checked={!!chart.byRow} onChange={(e) => set({ byRow: e.target.checked || undefined })} /> {tt("Series en filas")}</label>}
          {(chart.type === "column" || chart.type === "bar" || chart.type === "area") && <label><input type="checkbox" checked={!!chart.stacked} onChange={(e) => set({ stacked: e.target.checked || undefined })} /> {tt("Apilado")}</label>}
          <label><input type="checkbox" checked={!chart.noLegend} onChange={(e) => set({ noLegend: e.target.checked ? undefined : true })} /> {tt("Mostrar leyenda")}</label>
        </div>

        <p className="cj-panel-hint">{tt("La primera fila y la primera columna con texto se usan como nombres de series y categorías. Arrastra el gráfico para moverlo y la esquina para cambiar su tamaño.")}</p>

        <button type="button" className="cj-danger" onClick={onDelete}><Trash2 size={15} /> {tt("Eliminar gráfico")}</button>
      </div>
    </SidePanel>
  );
}
