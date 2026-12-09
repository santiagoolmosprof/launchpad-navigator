import { useEffect, useMemo, useState } from "react";
import type { Editor } from "@tiptap/react";
import type { Node as PMNode } from "@tiptap/pm/model";
import { ChevronDown, ChevronUp, Replace, X } from "lucide-react";
import { searchDocument, type MatchRange } from "../search";

import { tt } from "@/suite/i18n";
export type FindScope = { id: string; label: string; test: (node: PMNode) => boolean };

/**
 * Buscar y reemplazar común a las apps de texto. Opciones: mayúsculas, palabra completa y, si la
 * app lo ofrece, un ámbito (en Guion: solo diálogos, solo un personaje…).
 */
export function FindReplace({ editor, onClose, scopes = [] }: { editor: Editor | null; onClose: () => void; scopes?: FindScope[] }) {
  const [query, setQuery] = useState(() => {
    const sel = editor?.state.selection;
    return sel && !sel.empty ? editor!.state.doc.textBetween(sel.from, sel.to).slice(0, 80) : "";
  });
  const [replacement, setReplacement] = useState("");
  const [active, setActive] = useState(0);
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [scope, setScope] = useState("all");
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!editor) return;
    const refresh = () => setTick((t) => t + 1);
    editor.on("update", refresh);
    return () => { editor.off("update", refresh); };
  }, [editor]);

  const filter = scopes.find((s) => s.id === scope)?.test;
  const matches = useMemo(() => {
    void tick;
    return editor && query ? searchDocument(editor.state.doc, query, { matchCase, wholeWord, filter }) : [];
  }, [editor, query, tick, matchCase, wholeWord, filter]);

  const focus = (i: number, list: MatchRange[] = matches) => {
    if (!editor || !list.length) return;
    const k = ((i % list.length) + list.length) % list.length;
    setActive(k);
    editor.chain().focus().setTextSelection(list[k]).scrollIntoView().run();
  };
  const replaceOne = () => {
    if (!editor || !matches.length) return;
    const m = matches[Math.min(active, matches.length - 1)];
    editor.view.dispatch(editor.state.tr.insertText(replacement, m.from, m.to));
  };
  const replaceAll = () => {
    if (!editor || !matches.length) return;
    const tr = editor.state.tr;
    for (let i = matches.length - 1; i >= 0; i--) tr.insertText(replacement, matches[i].from, matches[i].to);
    editor.view.dispatch(tr);
    setActive(0);
  };

  return (
    <div className="st-find no-print" role="search" onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="st-find-head">
        <span>{tt("Buscar y reemplazar")}</span>
        <button type="button" className="st-tool" onClick={onClose} aria-label={tt("Cerrar buscador")}><X size={14} /></button>
      </div>
      <div className="st-find-row">
        <input className="st-input" autoFocus value={query} placeholder={tt("Buscar…")} aria-label={tt("Buscar")}
          onChange={(e) => { setQuery(e.target.value); setActive(0); }}
          onKeyDown={(e) => { if (e.key === "Enter") focus(active + (e.shiftKey ? -1 : 1)); }} />
        <span className="st-find-count" aria-live="polite">{matches.length ? `${Math.min(active + 1, matches.length)}/${matches.length}` : "0/0"}</span>
        <button type="button" className="st-tool" disabled={!matches.length} onClick={() => focus(active - 1)} aria-label={tt("Anterior")}><ChevronUp size={14} /></button>
        <button type="button" className="st-tool" disabled={!matches.length} onClick={() => focus(active + 1)} aria-label={tt("Siguiente")}><ChevronDown size={14} /></button>
      </div>
      <div className="st-find-row">
        <input className="st-input" value={replacement} placeholder={tt("Reemplazar por…")} aria-label={tt("Reemplazar por")} onChange={(e) => setReplacement(e.target.value)} />
      </div>
      <div className="st-find-opts">
        <label><input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} /> {tt("Mayúsculas")}</label>
        <label><input type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} /> {tt("Palabra completa")}</label>
        {scopes.length > 0 && (
          <select className="st-select" aria-label={tt("Buscar en")} value={scope} onChange={(e) => { setScope(e.target.value); setActive(0); }}>
            <option value="all">{tt("En todo")}</option>
            {scopes.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        )}
      </div>
      <div className="st-find-actions">
        <button type="button" className="st-action" disabled={!matches.length} onClick={replaceOne}><Replace size={13} /> {tt("Reemplazar")}</button>
        <button type="button" className="st-action is-primary" disabled={!matches.length} onClick={replaceAll}>{tt("Reemplazar todo")}</button>
      </div>
    </div>
  );
}
