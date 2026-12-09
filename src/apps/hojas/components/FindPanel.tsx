/** Buscar y reemplazar en celdas, en la hoja o en todo el libro. */
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Replace, X } from "lucide-react";
import { tt } from "@/suite/i18n";
import { display } from "../lib/format";
import type { Calc } from "../lib/formula";
import { unkey, type Workbook } from "../lib/model";

export type FindHit = { si: number; r: number; c: number };

type Props = {
  book: Workbook;
  si: number;
  calc: Calc;
  replace: boolean;
  onGo: (hit: FindHit) => void;
  /** Sustituye el contenido de varias celdas de una vez (un solo paso de deshacer). */
  onReplace: (edits: (FindHit & { text: string })[]) => void;
  onClose: () => void;
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function FindPanel({ book, si, calc, replace, onGo, onReplace, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [whole, setWhole] = useState(false);
  const [scope, setScope] = useState<"sheet" | "book">("sheet");
  const [lookIn, setLookIn] = useState<"values" | "formulas">("values");
  const [active, setActive] = useState(0);
  const [showReplace, setShowReplace] = useState(replace);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (replace) setShowReplace(true); input.current?.focus(); input.current?.select(); }, [replace]);

  const re = useMemo(() => {
    if (!query) return null;
    const body = escape(query);
    return new RegExp(whole ? `^${body}$` : body, matchCase ? "g" : "gi");
  }, [query, matchCase, whole]);

  const textOf = (s: number, r: number, c: number, raw: string) =>
    lookIn === "formulas" ? raw : display(calc.value(s, r, c), book.sheets[s].cells[`${r},${c}`]?.st);

  const matches = useMemo(() => {
    if (!re) return [] as FindHit[];
    const out: FindHit[] = [];
    const order = scope === "book" ? [si, ...book.sheets.map((_, i) => i).filter((i) => i !== si)] : [si];
    for (const s of order) {
      const sheet = book.sheets[s];
      const keys = Object.keys(sheet.cells).map((k) => unkey(k)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      for (const [r, c] of keys) {
        const raw = sheet.cells[`${r},${c}`]?.v ?? "";
        if (!raw) continue;
        re.lastIndex = 0;
        if (re.test(textOf(s, r, c, raw))) out.push({ si: s, r, c });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [re, scope, lookIn, book, si, calc]);

  const count = matches.length;
  const idx = count ? ((active % count) + count) % count : 0;
  const go = (i: number) => { if (!count) return; const n = ((i % count) + count) % count; setActive(n); onGo(matches[n]); };
  useEffect(() => { if (count) onGo(matches[Math.min(active, count - 1)]); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, matchCase, whole, scope, lookIn]);

  /** Texto nuevo de una celda: se reemplaza en el contenido escrito, no en el valor calculado. */
  const replaced = (h: FindHit): string | null => {
    if (!re) return null;
    const raw = book.sheets[h.si].cells[`${h.r},${h.c}`]?.v ?? "";
    if (raw.startsWith("=") && lookIn === "values") return null;
    re.lastIndex = 0;
    if (!re.test(raw)) return null;
    re.lastIndex = 0;
    return raw.replace(re, () => replacement);
  };
  const replaceOne = () => {
    if (!count) return;
    const h = matches[idx];
    const t = replaced(h);
    if (t === null) { go(idx + 1); return; }
    onReplace([{ ...h, text: t }]);
  };
  const replaceAll = () => {
    const edits = matches.map((h) => ({ ...h, text: replaced(h) })).filter((e): e is FindHit & { text: string } => e.text !== null);
    if (edits.length) onReplace(edits);
    return edits.length;
  };
  const [note, setNote] = useState<string | null>(null);

  return (
    <div className="st-find cj-find no-print" role="search" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}>
      <div className="st-find-head">
        <span>{showReplace ? tt("Buscar y reemplazar") : tt("Buscar")}</span>
        <button type="button" className="st-tool" onClick={onClose} aria-label={tt("Cerrar buscador")}><X size={14} /></button>
      </div>
      <div className="st-find-row">
        <input ref={input} className="st-input" value={query} placeholder={tt("Buscar…")} aria-label={tt("Buscar")}
          onChange={(e) => { setQuery(e.target.value); setActive(0); setNote(null); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); go(idx + (e.shiftKey ? -1 : 1)); } }} />
        <span className="st-find-count" aria-live="polite">{count ? `${idx + 1}/${count}` : "0/0"}</span>
        <button type="button" className="st-tool" disabled={!count} onClick={() => go(idx - 1)} aria-label={tt("Anterior")}><ChevronUp size={14} /></button>
        <button type="button" className="st-tool" disabled={!count} onClick={() => go(idx + 1)} aria-label={tt("Siguiente")}><ChevronDown size={14} /></button>
      </div>
      {showReplace && (
        <div className="st-find-row">
          <input className="st-input" value={replacement} placeholder={tt("Reemplazar por…")} aria-label={tt("Reemplazar por")} onChange={(e) => setReplacement(e.target.value)} />
        </div>
      )}
      <div className="st-find-opts">
        <label><input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} /> {tt("Mayúsculas")}</label>
        <label><input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} /> {tt("Celda completa")}</label>
      </div>
      <div className="st-find-opts">
        <select className="st-select" aria-label={tt("Buscar en")} value={scope} onChange={(e) => { setScope(e.target.value as "sheet" | "book"); setActive(0); }}>
          <option value="sheet">{tt("Esta hoja")}</option>
          <option value="book">{tt("Todo el libro")}</option>
        </select>
        <select className="st-select" aria-label={tt("Buscar dentro de")} value={lookIn} onChange={(e) => { setLookIn(e.target.value as "values" | "formulas"); setActive(0); }}>
          <option value="values">{tt("Valores")}</option>
          <option value="formulas">{tt("Fórmulas")}</option>
        </select>
      </div>
      {showReplace
        ? <div className="st-find-actions">
            <button type="button" className="st-action" disabled={!count} onClick={replaceOne}><Replace size={13} /> {tt("Reemplazar")}</button>
            <button type="button" className="st-action is-primary" disabled={!count} onClick={() => { const n = replaceAll(); setNote(n === 1 ? tt("1 celda cambiada.") : n ? tt("{0} celdas cambiadas.", n) : tt("No se cambió nada: las coincidencias están en resultados de fórmulas.")); }}>{tt("Reemplazar todo")}</button>
          </div>
        : <div className="st-find-actions"><button type="button" className="st-action" onClick={() => setShowReplace(true)}><Replace size={13} /> {tt("Reemplazar…")}</button></div>}
      {note && <p className="cj-find-note">{note}</p>}
      {showReplace && lookIn === "values" && <p className="cj-find-note">{tt("Con «Valores» no se tocan las fórmulas. Elige «Fórmulas» para reemplazar dentro de ellas.")}</p>}
    </div>
  );
}
