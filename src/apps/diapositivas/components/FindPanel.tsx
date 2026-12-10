import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Replace, X } from "lucide-react";
import { tt } from "@/suite/i18n";
import type { Deck } from "../lib/model";
import { findAll, replace, type Hit } from "../lib/find";

/** Buscar y reemplazar de Clara (con el mismo aspecto que el de las otras apps). */
export function FindPanel({ deck, onGo, onChange, onClose }: { deck: Deck; onGo: (h: Hit) => void; onChange: (d: Deck) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [rep, setRep] = useState("");
  const [active, setActive] = useState(0);
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const opts = { matchCase, wholeWord };
  const hits = useMemo(() => findAll(deck, query, { matchCase, wholeWord }), [deck, query, matchCase, wholeWord]);
  const k = hits.length ? Math.min(active, hits.length - 1) : 0;

  const focus = (i: number) => {
    if (!hits.length) return;
    const j = ((i % hits.length) + hits.length) % hits.length;
    setActive(j);
    onGo(hits[j]);
  };

  return (
    <div className="st-find cl-find no-print" role="search" onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="st-find-head">
        <span>{tt("Buscar y reemplazar")}</span>
        <button type="button" className="st-tool" onClick={onClose} aria-label={tt("Cerrar buscador")}><X size={14} /></button>
      </div>
      <div className="st-find-row">
        <input className="st-input" autoFocus value={query} placeholder={tt("Buscar…")} aria-label={tt("Buscar")}
          onChange={(e) => { setQuery(e.target.value); setActive(0); }}
          onKeyDown={(e) => { if (e.key === "Enter") focus(k + (e.shiftKey ? -1 : 1)); }} />
        <span className="st-find-count" aria-live="polite">{hits.length ? `${k + 1}/${hits.length}` : "0/0"}</span>
        <button type="button" className="st-tool" disabled={!hits.length} onClick={() => focus(k - 1)} aria-label={tt("Anterior")}><ChevronUp size={14} /></button>
        <button type="button" className="st-tool" disabled={!hits.length} onClick={() => focus(k + 1)} aria-label={tt("Siguiente")}><ChevronDown size={14} /></button>
      </div>
      <div className="st-find-row">
        <input className="st-input" value={rep} placeholder={tt("Reemplazar por…")} aria-label={tt("Reemplazar por")} onChange={(e) => setRep(e.target.value)} />
      </div>
      <div className="st-find-opts">
        <label><input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} /> {tt("Mayúsculas")}</label>
        <label><input type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} /> {tt("Palabra completa")}</label>
      </div>
      {hits.length > 0 && (
        <ul className="cl-find-list">
          {hits.slice(0, 60).map((h, i) => (
            <li key={i}>
              <button type="button" className={i === k ? "is-on" : undefined} onClick={() => focus(i)}>
                <b>{h.notes ? tt("Notas · {0}", h.si + 1) : h.si + 1}</b><span>{h.text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="st-find-actions">
        <button type="button" className="st-action" disabled={!hits.length} onClick={() => { onChange(replace(deck, query, rep, opts, hits[k])); }}><Replace size={13} /> {tt("Reemplazar")}</button>
        <button type="button" className="st-action is-primary" disabled={!hits.length} onClick={() => { onChange(replace(deck, query, rep, opts)); setActive(0); }}>{tt("Reemplazar todo")}</button>
      </div>
    </div>
  );
}
