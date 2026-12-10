/** Cuadro «Formato de número»: categorías, decimales y códigos propios con vista previa. */
import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { locale, tt } from "@/suite/i18n";
import type { Scalar } from "../lib/formula";
import { display, displayColor, styleCode } from "../lib/format";
import { fileCode, localCode } from "../lib/numfmt";
import type { CellStyle, NumFmt } from "../lib/model";

const CATS: { id: NumFmt; label: string; dec?: boolean }[] = [
  { id: "general", label: "General" }, { id: "number", label: "Número", dec: true }, { id: "currency", label: "Moneda (€)", dec: true },
  { id: "accounting", label: "Contabilidad", dec: true }, { id: "percent", label: "Porcentaje", dec: true }, { id: "scientific", label: "Científica", dec: true },
  { id: "fraction", label: "Fracción" }, { id: "date", label: "Fecha" }, { id: "time", label: "Hora" }, { id: "datetime", label: "Fecha y hora" },
  { id: "text", label: "Texto" }, { id: "custom", label: "Personalizado" },
];

/** Códigos de ejemplo (en la forma de los archivos; se muestran con los separadores del idioma). */
const PRESETS = [
  "0", "0.00", "#,##0", "#,##0.00", '#,##0.00 "€"', '#,##0.00 "€";[Red]-#,##0.00 "€"', "0%", "0.00%", "#,##0,\" mil\"",
  "dd/mm/yyyy", "d \"de\" mmmm \"de\" yyyy", "dddd, d mmmm", "mmm-yy", "h:mm", "h:mm:ss", "h:mm AM/PM", "[h]:mm", "dd/mm/yyyy h:mm",
  "0.00E+00", "# ?/?", "# ??/??", '000000', '"Tel." 000 000 000', '[Green]▲ 0.0%;[Red]▼ 0.0%;0.0%', '[>=1000000]0.0,," M";[>=1000]0.0," k";0',
];

export function FormatDialog({ style, value, onApply, onClose }: { style: CellStyle; value: Scalar; onApply: (patch: Pick<CellStyle, "fmt" | "dec" | "code">) => void; onClose: () => void }) {
  const es = locale().startsWith("es");
  const [cat, setCat] = useState<NumFmt>(style.fmt ?? "general");
  const [dec, setDec] = useState<number>(style.dec ?? (style.fmt === "percent" ? 0 : 2));
  const [code, setCode] = useState(() => localCode(style.fmt === "custom" ? style.code ?? "" : styleCode(style) ?? "#,##0.00", es));
  const sample: Scalar = typeof value === "number" ? value : typeof value === "string" && value ? value : cat === "date" || cat === "datetime" || cat === "time" ? 46000.6 : 1234.5678;
  const patch = useMemo((): Pick<CellStyle, "fmt" | "dec" | "code"> => {
    if (cat === "custom") return { fmt: "custom", code: fileCode(code, es), dec: undefined };
    const info = CATS.find((c) => c.id === cat);
    return { fmt: cat === "general" ? undefined : cat, dec: info?.dec ? dec : undefined, code: undefined };
  }, [cat, dec, code, es]);
  const st = { ...style, ...patch };
  let preview = "";
  let color: string | undefined;
  try { preview = display(sample, st); color = displayColor(sample, st); } catch { preview = "—"; }
  const info = CATS.find((c) => c.id === cat);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog cj-fmt-dialog max-w-2xl">
        <DialogTitle>{tt("Formato de número")}</DialogTitle>
        <DialogDescription className="sr-only">{tt("Elige cómo se muestran los números, fechas y horas de las celdas seleccionadas.")}</DialogDescription>
        <div className="cj-fmt-body">
          <div className="cj-fmt-cats" role="listbox" aria-label={tt("Categoría")}>
            {CATS.map((c) => <button key={c.id} type="button" role="option" aria-selected={c.id === cat} className={c.id === cat ? "is-on" : undefined} onClick={() => setCat(c.id)}>{tt(c.label)}</button>)}
          </div>
          <div className="cj-fmt-main">
            <div className="cj-fmt-preview"><span className="st-muted">{tt("Muestra")}</span><strong style={{ color }}>{preview || " "}</strong></div>
            {info?.dec && (
              <label className="st-field">{tt("Decimales")}
                <input className="st-input" type="number" min={0} max={10} value={dec} onChange={(e) => setDec(Math.max(0, Math.min(10, Number(e.target.value) || 0)))} />
              </label>
            )}
            {cat === "custom" && (
              <>
                <label className="st-field">{tt("Código de formato")}
                  <input className="st-input cj-mono" value={code} spellCheck={false} autoFocus onChange={(e) => setCode(e.target.value)} />
                </label>
                <div className="cj-fmt-presets">
                  {PRESETS.map((p) => { const lc = localCode(p, es); return <button key={p} type="button" className={lc === code ? "is-on" : undefined} onClick={() => setCode(lc)}><code>{lc}</code><span>{display(typeof sample === "number" ? sample : 1234.5678, { fmt: "custom", code: p })}</span></button>; })}
                </div>
                <p className="cj-hint">{tt("Usa 0 y # para las cifras, {0} para los decimales y {1} para los miles. Separa con «;» el formato de positivos, negativos, cero y texto. Escribe el texto fijo entre comillas y los colores entre corchetes, como [Rojo].", es ? "," : ".", es ? "." : ",")}</p>
              </>
            )}
            {(cat === "date" || cat === "time" || cat === "datetime") && <p className="cj-hint">{tt("Para otros estilos de fecha u hora, elige «Personalizado».")}</p>}
            {cat === "text" && <p className="cj-hint">{tt("Lo que escribas se guarda tal cual, aunque parezca un número o una fórmula.")}</p>}
          </div>
        </div>
        <div className="st-dialog-actions">
          <button type="button" className="st-action" onClick={onClose}>{tt("Cancelar")}</button>
          <button type="button" className="st-action is-primary" onClick={() => { onApply(patch); onClose(); }}>{tt("Aplicar")}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
