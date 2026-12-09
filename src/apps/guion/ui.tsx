import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { CARD_COLORS } from "./lib/utils";

import { tt } from "@/suite/i18n";
/** Pequeño diálogo para pedir un texto (nombre de versión, personaje…). */
export function PromptDialog({ open, title, label, initial = "", confirm = "Aceptar", onClose, onSubmit }: { open: boolean; title: string; label: string; initial?: string; confirm?: string; onClose: () => void; onSubmit: (v: string) => void }) {
  const [v, setV] = useState(initial);
  useEffect(() => { if (open) setV(initial); }, [open, initial]);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog">
        <DialogTitle>{title}</DialogTitle>
        <form onSubmit={(e) => { e.preventDefault(); if (v.trim()) { onSubmit(v.trim()); onClose(); } }}>
          <label className="gs-field">{label}<input autoFocus className="st-input" value={v} onChange={(e) => setV(e.target.value)} /></label>
          <div className="st-dialog-actions"><button type="button" className="st-action" onClick={onClose}>{tt("Cancelar")}</button><button type="submit" className="st-action is-primary">{confirm}</button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ColorPicker({ value, onChange }: { value?: string; onChange: (c: string) => void }) {
  return (
    <div className="gs-colors" role="radiogroup" aria-label={tt("Color")}>
      {Object.entries(CARD_COLORS).map(([k, c]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} aria-label={k} title={k} className={`gs-color ${value === k ? "is-on" : ""}`} style={{ background: c }} onClick={() => onChange(k)} />
      ))}
    </div>
  );
}

export function ViewHead({ title, description, children }: { title: string; description?: string; children?: React.ReactNode }) {
  return (
    <div className="gs-view-head">
      <div><h1>{title}</h1>{description && <p>{description}</p>}</div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export const colorOf = (k?: string) => CARD_COLORS[k ?? "slate"] ?? k ?? CARD_COLORS.slate;
