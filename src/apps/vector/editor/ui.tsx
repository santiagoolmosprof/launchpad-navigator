import { ChevronDown, ChevronRight } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useEd } from "./store";

import { tt } from "@/suite/i18n";
export function Num({
  value, onChange, label, step = 1, min, max, suffix, width = 64, title, disabled, precision = 2,
}: {
  value: number | null; onChange: (v: number) => void; label?: string; step?: number; min?: number; max?: number;
  suffix?: string; width?: number; title?: string; disabled?: boolean; precision?: number;
}) {
  const fmt = (v: number | null) => (v == null || isNaN(v) ? "" : String(+v.toFixed(precision)));
  const [txt, setTxt] = useState(fmt(value));
  useEffect(() => setTxt(fmt(value)), [value]);
  const commit = () => {
    if (txt === fmt(value)) return;
    let v = Number(txt.replace(",", "."));
    if (txt.trim() === "" || isNaN(v)) return setTxt(fmt(value));
    if (min != null) v = Math.max(min, v);
    if (max != null) v = Math.min(max, v);
    onChange(v);
  };
  return (
    <label className="vs-num" title={title} style={{ width }}>
      {label && <span className="vs-num-label">{label}</span>}
      <input
        inputMode="decimal"
        value={txt}
        disabled={disabled}
        placeholder={value == null ? "—" : undefined}
        aria-label={title ?? label}
        onChange={(e) => setTxt(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") { commit(); (e.target as HTMLInputElement).blur(); }
          if (e.key === "Escape") { setTxt(fmt(value)); (e.target as HTMLInputElement).blur(); }
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const d = (e.key === "ArrowUp" ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
            let v = (value ?? 0) + d;
            if (min != null) v = Math.max(min, v);
            if (max != null) v = Math.min(max, v);
            onChange(v);
          }
        }}
      />
      {suffix && <span className="vs-num-suffix">{suffix}</span>}
    </label>
  );
}

export function Section({ id, title, children, actions }: { id: string; title: string; children: ReactNode; actions?: ReactNode }) {
  const closed = useEd((s) => !!s.ui.closedSections[id]);
  const setUI = useEd((s) => s.setUI);
  const cs = useEd((s) => s.ui.closedSections);
  return (
    <section className="vs-section">
      <header className="vs-section-head">
        <button className="vs-section-toggle" aria-expanded={!closed} onClick={() => setUI({ closedSections: { ...cs, [id]: !closed } })}>
          {closed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
          {title}
        </button>
        <div className="flex items-center gap-0.5">{actions}</div>
      </header>
      {!closed && <div className="vs-section-body">{children}</div>}
    </section>
  );
}

export function IconBtn({ title, onClick, children, active, disabled, className = "" }: { title: string; onClick?: () => void; children: ReactNode; active?: boolean; disabled?: boolean; className?: string }) {
  return (
    <button type="button" className={`vs-icon-btn ${active ? "is-active" : ""} ${className}`} title={title} aria-label={title} aria-pressed={active} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

export function HexInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [t, setT] = useState(value);
  useEffect(() => setT(value), [value]);
  const commit = () => {
    let v = t.trim();
    if (!v.startsWith("#")) v = "#" + v;
    if (/^#[0-9a-f]{3}$/i.test(v)) v = "#" + v.slice(1).split("").map((c) => c + c).join("");
    if (/^#[0-9a-f]{6}$/i.test(v)) onChange(v.toLowerCase());
    else setT(value);
  };
  return (
    <input className="vs-text-input w-[76px] font-mono" aria-label={tt("Color hexadecimal")} value={t} onChange={(e) => setT(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} />
  );
}

export const hexToRgb = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const rgbToHex = (r: number, g: number, b: number) => "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
