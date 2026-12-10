/** Menú del autofiltro de una columna: ordenar, buscar y marcar los valores que se ven. */
import { useMemo, useState } from "react";
import { ArrowDownAZ, ArrowUpAZ, Search } from "lucide-react";
import { tt } from "@/suite/i18n";

type Props = {
  x: number;
  y: number;
  values: { text: string; n: number }[];
  hidden: string[];
  onApply: (hidden: string[]) => void;
  onSort: (asc: boolean) => void;
  onClose: () => void;
};

export function FilterMenu({ x, y, values, hidden, onApply, onSort, onClose }: Props) {
  const [off, setOff] = useState(() => new Set(hidden));
  const [q, setQ] = useState("");
  const shown = useMemo(() => values.filter((v) => v.text.toLowerCase().includes(q.toLowerCase())), [values, q]);
  const allOn = shown.every((v) => !off.has(v.text));
  const toggleAll = () => setOff((s) => { const n = new Set(s); for (const v of shown) { if (allOn) n.add(v.text); else n.delete(v.text); } return n; });
  const label = (t: string) => (t === "" ? tt("(Vacías)") : t);

  return (
    <div className="cj-menu cj-filter" role="dialog" aria-label={tt("Filtro")} style={{ left: Math.min(x, window.innerWidth - 270), top: Math.min(y, window.innerHeight - 420) }}
      onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <button type="button" className="cj-menu-item" onClick={() => onSort(true)}><ArrowDownAZ size={15} /> {tt("Ordenar de A a Z")}</button>
      <button type="button" className="cj-menu-item" onClick={() => onSort(false)}><ArrowUpAZ size={15} /> {tt("Ordenar de Z a A")}</button>
      <div className="cj-ctx-sep" />
      <label className="cj-filter-search"><Search size={14} /><input autoFocus value={q} placeholder={tt("Buscar…")} aria-label={tt("Buscar valores")} onChange={(e) => setQ(e.target.value)} /></label>
      <div className="cj-filter-list">
        <label className="cj-filter-row is-all"><input type="checkbox" checked={allOn} onChange={toggleAll} /> <span>{q ? tt("Todos los resultados") : tt("Seleccionar todo")}</span></label>
        {shown.map((v) => (
          <label key={v.text} className="cj-filter-row">
            <input type="checkbox" checked={!off.has(v.text)} onChange={() => setOff((s) => { const n = new Set(s); if (n.has(v.text)) n.delete(v.text); else n.add(v.text); return n; })} />
            <span className={v.text === "" ? "is-muted" : undefined}>{label(v.text)}</span><em>{v.n}</em>
          </label>
        ))}
        {!shown.length && <p className="cj-filter-none">{tt("Sin coincidencias")}</p>}
      </div>
      <div className="cj-filter-actions">
        <button type="button" className="st-action" onClick={() => onApply([])} disabled={!hidden.length}>{tt("Quitar filtro")}</button>
        <span />
        <button type="button" className="st-action" onClick={onClose}>{tt("Cancelar")}</button>
        <button type="button" className="st-action is-primary" disabled={values.length > 0 && values.every((v) => off.has(v.text))} onClick={() => onApply([...off])}>{tt("Aceptar")}</button>
      </div>
    </div>
  );
}

/** Lista desplegable de una celda con validación de tipo lista. */
export function ListMenu({ x, y, options, current, onPick, onClose }: { x: number; y: number; options: string[]; current: string; onPick: (v: string) => void; onClose: () => void }) {
  return (
    <div className="cj-menu cj-list" role="listbox" aria-label={tt("Opciones")} style={{ left: Math.max(8, Math.min(x - 200, window.innerWidth - 210)), top: Math.min(y, window.innerHeight - 260) }}
      onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      {options.map((o, i) => (
        <button key={o} type="button" role="option" autoFocus={i === 0} aria-selected={o === current} className={`cj-menu-item${o === current ? " is-on" : ""}`} onClick={() => onPick(o)}>{o}</button>
      ))}
      {!options.length && <p className="cj-filter-none">{tt("La lista está vacía.")}</p>}
    </div>
  );
}
