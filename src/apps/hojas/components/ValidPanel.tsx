/** Panel de validación de datos para las celdas seleccionadas. */
import { useEffect, useState } from "react";
import { Trash2, X } from "lucide-react";
import { SidePanel } from "@/suite/shell/AppShell";
import { tt } from "@/suite/i18n";
import { newRuleId, parseRange, rectAddr, type Validation, type ValidType } from "../lib/model";

const TYPES: { id: ValidType; label: string }[] = [
  { id: "list", label: "Lista de opciones" },
  { id: "number", label: "Número" },
  { id: "integer", label: "Número entero" },
  { id: "date", label: "Fecha" },
  { id: "length", label: "Longitud del texto" },
];

type Props = { current: Validation | null; selection: string; onSave: (v: Validation) => void; onRemove: () => void; onClose: () => void };

export function ValidPanel({ current, selection, onSave, onRemove, onClose }: Props) {
  const fresh = (): Validation => ({ id: newRuleId(), range: selection, type: "list", list: "", strict: true });
  const [v, setV] = useState<Validation>(() => current ? { ...current } : fresh());
  useEffect(() => { setV(current ? { ...current } : fresh()); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, selection]);
  const set = (patch: Partial<Validation>) => setV((x) => ({ ...x, ...patch }));
  const ok = !!parseRange(v.range) && (v.type === "list" ? !!v.list?.trim() : !!(v.min?.trim() || v.max?.trim()));

  return (
    <SidePanel side="right" className="cj-side-panel" title={tt("Validación de datos")} actions={<button type="button" className="st-tool" title={tt("Cerrar")} aria-label={tt("Cerrar")} onClick={onClose}><X size={16} /></button>}>
      <div className="cj-panel">
        <label className="st-field" style={{ marginTop: 0 }}>{tt("Celdas")}
          <input className="st-input" value={v.range} spellCheck={false} aria-invalid={!parseRange(v.range)} onChange={(e) => set({ range: e.target.value.toUpperCase() })} />
        </label>
        <label className="st-field">{tt("Permitir")}
          <select className="st-select" value={v.type} onChange={(e) => set({ type: e.target.value as ValidType })}>
            {TYPES.map((t) => <option key={t.id} value={t.id}>{tt(t.label)}</option>)}
          </select>
        </label>
        {v.type === "list"
          ? <>
              <label className="st-field">{tt("Opciones")}
                <textarea className="st-input cj-textarea" rows={3} value={v.list ?? ""} placeholder={tt("Pendiente, En curso, Hecho")} onChange={(e) => set({ list: e.target.value })} />
              </label>
              <p className="cj-panel-hint" style={{ marginTop: 6 }}>{tt("Sepáralas con comas, o escribe un rango como =F1:F5 para tomarlas de la hoja.")}</p>
            </>
          : <div className="cj-args is-labeled">
              <label className="st-field">{v.type === "length" ? tt("Mínimo de caracteres") : tt("Mínimo")}<input className="st-input" value={v.min ?? ""} placeholder={v.type === "date" ? "01/01/2026" : "0"} onChange={(e) => set({ min: e.target.value || undefined })} /></label>
              <label className="st-field">{v.type === "length" ? tt("Máximo de caracteres") : tt("Máximo")}<input className="st-input" value={v.max ?? ""} placeholder={v.type === "date" ? "31/12/2026" : "100"} onChange={(e) => set({ max: e.target.value || undefined })} /></label>
            </div>}

        <div className="cj-panel-label" style={{ marginTop: 14 }}>{tt("Si no se cumple")}</div>
        <div className="cj-checks" style={{ marginTop: 0 }}>
          <label><input type="radio" name="cj-strict" checked={v.strict} onChange={() => set({ strict: true })} /> {tt("Rechazar el valor")}</label>
          <label><input type="radio" name="cj-strict" checked={!v.strict} onChange={() => set({ strict: false })} /> {tt("Aceptarlo y avisar")}</label>
        </div>
        <label className="st-field">{tt("Mensaje de error (opcional)")}
          <input className="st-input" value={v.msg ?? ""} placeholder={tt("Se genera solo")} onChange={(e) => set({ msg: e.target.value || undefined })} />
        </label>
        <p className="cj-panel-hint">{tt("Las celdas que ya no cumplan la regla se marcan con un triángulo rojo.")}</p>

        <div className="cj-panel-buttons">
          {current && <button type="button" className="cj-danger" style={{ marginTop: 0 }} onClick={onRemove}><Trash2 size={14} /> {tt("Quitar")}</button>}
          <span style={{ flex: 1 }} />
          <button type="button" className="st-action is-primary" disabled={!ok} onClick={() => onSave({ ...v, range: rectAddr(parseRange(v.range)!) })}>{tt("Guardar")}</button>
        </div>
      </div>
    </SidePanel>
  );
}
