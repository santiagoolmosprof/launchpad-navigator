import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/core";
import { Clapperboard, PenTool } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { buildSnapshot, embeddableEntries, embedParts, type EmbedKind, type EmbedPart } from "@/suite/embeds";
import type { SuiteEntry } from "@/suite/storage/registry";
import { getApp } from "@/suite/apps";

import { tt } from "@/suite/i18n";
/** Elegir un dibujo de Vector o un guion (o una escena) para incrustarlo en el documento. */
export function EmbedDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [entries, setEntries] = useState<SuiteEntry[] | null>(null);
  const [picked, setPicked] = useState<SuiteEntry | null>(null);
  const [parts, setParts] = useState<EmbedPart[] | null>(null);
  const [part, setPart] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { void embeddableEntries().then(setEntries); }, []);
  useEffect(() => {
    if (!picked) return;
    let alive = true;
    setParts(null);
    void embedParts(picked.kind as EmbedKind, picked.id).then((p) => { if (!alive) return; setParts(p); setPart(p[0]?.id ?? ""); });
    return () => { alive = false; };
  }, [picked]);

  const insert = async () => {
    if (!picked) return;
    setBusy(true);
    const ref = { kind: picked.kind as EmbedKind, docId: picked.id, part };
    const snap = await buildSnapshot(ref, picked.updatedAt);
    setBusy(false);
    if (!snap) { toast.error(tt("No se encontró el original en este navegador")); return; }
    editor.chain().focus().insertSuiteEmbed(ref, snap).run();
    toast.success(tt("Incrustado. Se actualizará cuando se guarde el original."));
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog max-w-2xl">
        <DialogTitle>{tt("Incrustar desde la suite")}</DialogTitle>
        <DialogDescription>{tt("Un dibujo de Gaudí o un guion de Lope. La copia del documento se actualiza sola cuando se guarda el original, y puedes fijarla.")}</DialogDescription>
        {entries == null ? <p className="st-muted text-xs">{tt("Cargando…")}</p> : !entries.length ? (
          <p className="st-muted text-xs">{tt("Aún no hay dibujos ni guiones guardados en este navegador. Crea uno en Gaudí o en Lope y vuelve aquí.")}</p>
        ) : (
          <div className="folio-embed-pick">
            <ul className="folio-embed-list" aria-label={tt("Documentos")}>
              {entries.map((e) => (
                <li key={`${e.kind}:${e.id}`}>
                  <button type="button" className={picked?.id === e.id && picked.kind === e.kind ? "is-on" : ""} onClick={() => setPicked(e)}>
                    <span className="folio-embed-thumb">{e.thumb ? <img src={e.thumb} alt="" /> : e.kind === "vector" ? <PenTool /> : <Clapperboard />}</span>
                    <span className="min-w-0"><strong className="block truncate">{e.title || tt("Sin título")}</strong><span className="st-muted text-[11px]">{getApp(e.kind).name}{e.meta ? ` · ${e.meta}` : ""}</span></span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="folio-embed-parts">
              {!picked ? <p className="st-muted text-xs">{tt("Elige un documento.")}</p> : parts == null ? <p className="st-muted text-xs">{tt("Cargando…")}</p> : !parts.length ? <p className="st-muted text-xs">{tt("Este documento no tiene contenido que incrustar.")}</p> : (
                <>
                  <div className="st-section-title">{picked.kind === "vector" ? tt("Mesa de trabajo") : tt("Qué incrustar")}</div>
                  <ul aria-label={tt("Partes")}>
                    {parts.map((p) => (
                      <li key={p.id}><label className="folio-embed-part"><input type="radio" name="part" checked={part === p.id} onChange={() => setPart(p.id)} /><span className="truncate">{p.label}</span>{p.hint && <span className="st-muted text-[11px]">{p.hint}</span>}</label></li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>
        )}
        <div className="st-dialog-actions">
          <button type="button" className="st-action" onClick={onClose}>{tt("Cancelar")}</button>
          <button type="button" className="st-action is-primary" disabled={!picked || !parts?.length || busy} onClick={() => void insert()}>{tt("Incrustar")}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
