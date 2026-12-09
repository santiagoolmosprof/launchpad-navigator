import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/react";
import { Check, CheckCheck, X, XCircle } from "lucide-react";
import { listChanges, type TrackedChange } from "../lib/track-changes";

import { tt } from "@/suite/i18n";
const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};

/** Panel de cambios rastreados: activar el control, revisar y aceptar o rechazar. */
export function ChangesPanel({ editor, enabled, onToggle, final, setFinal }: { editor: Editor | null; enabled: boolean; onToggle: () => void; final: boolean; setFinal: (v: boolean) => void }) {
  const [changes, setChanges] = useState<TrackedChange[]>([]);
  useEffect(() => {
    if (!editor) return;
    const upd = () => setChanges(listChanges(editor.state.doc));
    upd();
    editor.on("update", upd);
    return () => { editor.off("update", upd); };
  }, [editor]);
  const go = (c: TrackedChange) => editor?.chain().focus().setTextSelection({ from: c.from, to: c.to }).scrollIntoView().run();
  return (
    <div className="st-review">
      <div className="st-review-bar">
        <label className="folio-track-switch">
          <input type="checkbox" role="switch" checked={enabled} onChange={onToggle} />
          <span>{tt("Control de cambios")}</span>
        </label>
        <label className="st-muted ml-auto flex items-center gap-1 text-xs" title={tt("Muestra el texto como quedaría si se aceptan todos los cambios")}>
          <input type="checkbox" checked={final} onChange={(e) => setFinal(e.target.checked)} /> {tt("Vista final")}
        </label>
      </div>
      {changes.length > 0 && (
        <div className="folio-track-all">
          <button type="button" className="st-tool" onClick={() => editor?.commands.acceptChange()}><CheckCheck /> {tt("Aceptar todos")}</button>
          <button type="button" className="st-tool" onClick={() => editor?.commands.rejectChange()}><XCircle /> {tt("Rechazar todos")}</button>
        </div>
      )}
      <div className="st-review-list">
        {changes.map((c) => (
          <article key={c.id} className={`folio-change is-${c.kind}`} onClick={() => go(c)}>
            <header>
              <span className="folio-change-kind">{c.kind === "insertion" ? tt("Inserción") : tt("Eliminación")}</span>
              <span className="st-muted">{c.author} · {when(c.date)}</span>
            </header>
            <p>{c.text.length > 160 ? `${c.text.slice(0, 160)}…` : c.text}</p>
            <div className="folio-change-actions">
              <button type="button" className="st-tool" onClick={(e) => { e.stopPropagation(); editor?.commands.acceptChange(c.id); }}><Check /> {tt("Aceptar")}</button>
              <button type="button" className="st-tool" onClick={(e) => { e.stopPropagation(); editor?.commands.rejectChange(c.id); }}><X /> {tt("Rechazar")}</button>
            </div>
          </article>
        ))}
        {!changes.length && (
          <p className="st-muted st-review-empty">
            {enabled ? tt("Lo que escribas o borres quedará marcado con tu nombre para revisarlo después.") : tt("Activa el control de cambios para que las ediciones queden marcadas en lugar de aplicarse directamente (Ctrl+Mayús+E).")}
          </p>
        )}
      </div>
    </div>
  );
}
