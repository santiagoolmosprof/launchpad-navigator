/** Panel de formato condicional: lista de reglas de la hoja y editor de la regla elegida. */
import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { SidePanel } from "@/suite/shell/AppShell";
import { tt } from "@/suite/i18n";
import { describeRule } from "../lib/features";
import { newRuleId, parseRange, rectAddr, type CondRule, type CondStyle, type CondType } from "../lib/model";

/** Estilos predefinidos (fondo claro con texto oscuro del mismo tono, como en Excel). */
export const COND_STYLES: { label: string; style: CondStyle }[] = [
  { label: "Rojo claro", style: { bg: "#FBDDDA", color: "#9C1C14" } },
  { label: "Amarillo", style: { bg: "#FDF1C7", color: "#7A5A00" } },
  { label: "Verde", style: { bg: "#D8EFD9", color: "#1D6A2B" } },
  { label: "Azul", style: { bg: "#DCE8F8", color: "#1F4F96" } },
  { label: "Texto rojo", style: { color: "#C6413A" } },
  { label: "Negrita", style: { b: true } },
];
/** Escalas de color: el primer color es el del valor más bajo y el último el del más alto. */
export const SCALES: { label: string; colors: string[] }[] = [
  { label: "Bajos en rojo, altos en verde", colors: ["#F8696B", "#FFEB84", "#63BE7B"] },
  { label: "Bajos en verde, altos en rojo", colors: ["#63BE7B", "#FFEB84", "#F8696B"] },
  { label: "De blanco a verde", colors: ["#FFFFFF", "#63BE7B"] },
  { label: "De blanco a azul", colors: ["#FFFFFF", "#5A8AC6"] },
];
const BARS = ["#2F6BC4", "#00A88A", "#E5732E", "#D86C9C"];

const TYPES: { id: CondType; label: string; args: 0 | 1 | 2; hint?: string }[] = [
  { id: "gt", label: "Mayor que", args: 1 },
  { id: "lt", label: "Menor que", args: 1 },
  { id: "between", label: "Entre", args: 2 },
  { id: "eq", label: "Igual a", args: 1 },
  { id: "neq", label: "Distinto de", args: 1 },
  { id: "contains", label: "El texto contiene", args: 1 },
  { id: "notContains", label: "El texto no contiene", args: 1 },
  { id: "blank", label: "Está vacía", args: 0 },
  { id: "notBlank", label: "No está vacía", args: 0 },
  { id: "dup", label: "Valores duplicados", args: 0 },
  { id: "unique", label: "Valores únicos", args: 0 },
  { id: "top", label: "Los N mayores", args: 1, hint: "N" },
  { id: "bottom", label: "Los N menores", args: 1, hint: "N" },
  { id: "above", label: "Por encima de la media", args: 0 },
  { id: "below", label: "Por debajo de la media", args: 0 },
  { id: "scale", label: "Escala de color", args: 0 },
  { id: "bar", label: "Barras de datos", args: 0 },
];

type Props = { rules: CondRule[]; selection: string; onChange: (rules: CondRule[]) => void; onClose: () => void };

const swatch = (r: CondRule) => {
  if (r.type === "scale") return { background: `linear-gradient(90deg, ${(r.colors ?? SCALES[0].colors).join(", ")})` };
  if (r.type === "bar") return { background: `linear-gradient(90deg, ${r.colors?.[0] ?? BARS[0]} 60%, transparent 60%)` };
  return { background: r.style?.bg ?? "transparent", color: r.style?.color, fontWeight: r.style?.b ? 700 : 400 };
};

export function CondPanel({ rules, selection, onChange, onClose }: Props) {
  const [editing, setEditing] = useState<CondRule | null>(rules.length ? null : { id: newRuleId(), range: selection, type: "gt", a: "", style: COND_STYLES[0].style });
  const isNew = !!editing && !rules.some((r) => r.id === editing.id);
  const def = TYPES.find((t) => t.id === editing?.type) ?? TYPES[0];
  const set = (patch: Partial<CondRule>) => setEditing((e) => (e ? { ...e, ...patch } : e));
  const valid = !!editing && !!parseRange(editing.range) && (def.args < 1 || !!editing.a?.trim()) && (def.args < 2 || !!editing.b?.trim());

  const save = () => {
    if (!editing || !valid) return;
    const q = parseRange(editing.range)!;
    const r = { ...editing, range: rectAddr(q) };
    onChange(isNew ? [...rules, r] : rules.map((x) => (x.id === r.id ? r : x)));
    setEditing(null);
  };
  const move = (i: number, d: number) => { const n = [...rules]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); onChange(n); };

  return (
    <SidePanel side="right" className="cj-side-panel" title={tt("Formato condicional")} actions={<button type="button" className="st-tool" title={tt("Cerrar")} aria-label={tt("Cerrar")} onClick={onClose}><X size={16} /></button>}>
      <div className="cj-panel">
        {!editing && <>
          {rules.length === 0 && <p className="cj-panel-hint" style={{ marginTop: 0 }}>{tt("Esta hoja no tiene reglas. Las reglas colorean las celdas según su valor y se actualizan solas.")}</p>}
          <ul className="cj-rules">
            {rules.map((r, i) => (
              <li key={r.id}>
                <button type="button" className="cj-rule" onClick={() => setEditing({ ...r })}>
                  <span className="cj-rule-sw" style={swatch(r)}>{r.type !== "scale" && r.type !== "bar" ? "Aa" : ""}</span>
                  <span className="cj-rule-text"><strong>{describeRule(r)}</strong><em>{r.range}</em></span>
                </button>
                <span className="cj-rule-tools">
                  <button type="button" className="st-tool" disabled={i === 0} title={tt("Subir (más prioridad)")} aria-label={tt("Subir")} onClick={() => move(i, -1)}><ArrowUp size={14} /></button>
                  <button type="button" className="st-tool" disabled={i === rules.length - 1} title={tt("Bajar")} aria-label={tt("Bajar")} onClick={() => move(i, 1)}><ArrowDown size={14} /></button>
                  <button type="button" className="st-tool" title={tt("Eliminar regla")} aria-label={tt("Eliminar regla")} onClick={() => onChange(rules.filter((x) => x.id !== r.id))}><Trash2 size={14} /></button>
                </span>
              </li>
            ))}
          </ul>
          <button type="button" className="st-action cj-add" onClick={() => setEditing({ id: newRuleId(), range: selection, type: "gt", a: "", style: COND_STYLES[0].style })}><Plus size={14} /> {tt("Nueva regla")}</button>
          {rules.length > 1 && <p className="cj-panel-hint">{tt("Si dos reglas dan formato a la misma celda, manda la que está más arriba.")}</p>}
        </>}

        {editing && <>
          <label className="st-field" style={{ marginTop: 0 }}>{tt("Aplicar a")}
            <input className="st-input" value={editing.range} spellCheck={false} aria-invalid={!parseRange(editing.range)} onChange={(e) => set({ range: e.target.value.toUpperCase() })} />
          </label>
          {selection !== editing.range && <button type="button" className="cj-link" onClick={() => set({ range: selection })}>{tt("Usar la selección ({0})", selection)}</button>}

          <label className="st-field">{tt("Dar formato si")}
            <select className="st-select" value={editing.type} onChange={(e) => {
              const type = e.target.value as CondType;
              set({ type, ...(type === "scale" ? { colors: SCALES[0].colors } : type === "bar" ? { colors: [BARS[0]] } : { colors: undefined, style: editing.style ?? COND_STYLES[0].style }), ...(type === "top" || type === "bottom" ? { a: editing.a || "10" } : {}) });
            }}>
              {TYPES.map((t) => <option key={t.id} value={t.id}>{tt(t.label)}</option>)}
            </select>
          </label>
          {def.args >= 1 && (
            <div className="cj-args">
              <input className="st-input" value={editing.a ?? ""} placeholder={def.hint ?? tt("Valor o =fórmula")} aria-label={tt("Valor")} onChange={(e) => set({ a: e.target.value })} />
              {def.args === 2 && <><span>{tt("y")}</span><input className="st-input" value={editing.b ?? ""} placeholder={tt("Valor")} aria-label={tt("Segundo valor")} onChange={(e) => set({ b: e.target.value })} /></>}
            </div>
          )}

          {editing.type === "scale" && (
            <div className="cj-presets">
              {SCALES.map((s) => (
                <button key={s.label} type="button" className={editing.colors?.join() === s.colors.join() ? "is-on" : undefined} onClick={() => set({ colors: s.colors })} title={tt(s.label)}>
                  <span style={{ background: `linear-gradient(90deg, ${s.colors.join(", ")})` }} />{tt(s.label)}
                </button>
              ))}
            </div>
          )}
          {editing.type === "bar" && (
            <div className="cj-swatch-row">
              {BARS.map((c) => <button key={c} type="button" aria-label={c} className={editing.colors?.[0] === c ? "is-on" : undefined} style={{ background: c }} onClick={() => set({ colors: [c] })} />)}
            </div>
          )}
          {editing.type !== "scale" && editing.type !== "bar" && <>
            <div className="cj-panel-label" style={{ marginTop: 14 }}>{tt("Formato")}</div>
            <div className="cj-presets is-styles">
              {COND_STYLES.map((s) => (
                <button key={s.label} type="button" className={JSON.stringify(editing.style) === JSON.stringify(s.style) ? "is-on" : undefined} onClick={() => set({ style: s.style })}>
                  <span style={{ background: s.style.bg ?? "transparent", color: s.style.color, fontWeight: s.style.b ? 700 : 500 }}>Aa</span>{tt(s.label)}
                </button>
              ))}
            </div>
          </>}

          <div className="cj-panel-buttons">
            <button type="button" className="st-action" onClick={() => setEditing(null)}>{tt("Cancelar")}</button>
            <button type="button" className="st-action is-primary" disabled={!valid} onClick={save}>{isNew ? tt("Añadir regla") : tt("Guardar")}</button>
          </div>
        </>}
      </div>
    </SidePanel>
  );
}
