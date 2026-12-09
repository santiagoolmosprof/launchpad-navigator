import { useEffect, useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { Check, GitCompare, MessageSquarePlus, MoreHorizontal, Pencil, RotateCcw, Save, Trash2, Undo2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { diffText } from "./diff";
import { setSuiteAuthor, suiteAuthor, type DocComment } from "./comments";
import type { VersionMeta } from "./versions";

import { tt } from "@/suite/i18n";
export { autoVersion, type VersionMeta } from "./versions";

/*
 * Paneles de revisión comunes a Folio y Guion: comentarios anclados y historial de versiones.
 * Cada app solo aporta los datos (lista de comentarios, versiones y cómo convertirlas en texto)
 * y las acciones de guardar y restaurar; la interfaz y el comportamiento son los mismos.
 */

const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);
const when = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }) + (today ? "" : ` ${d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}`);
};
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

/** Crea un comentario vacío sobre la selección actual (el panel lo abre para escribirlo). */
export function commentFromSelection(editor: Editor | null): DocComment | null {
  if (!editor) return null;
  const { from, to, empty } = editor.state.selection;
  if (empty) return null;
  const quote = editor.state.doc.textBetween(from, to, "\n");
  if (!quote.trim()) return null;
  return { id: uid(), author: suiteAuthor(), date: new Date().toISOString(), text: "", quote, from, to, replies: [] };
}

export function useHasSelection(editor: Editor | null) {
  const [has, setHas] = useState(false);
  useEffect(() => {
    if (!editor) return;
    const upd = () => setHas(!editor.state.selection.empty);
    upd();
    editor.on("selectionUpdate", upd);
    return () => { editor.off("selectionUpdate", upd); };
  }, [editor]);
  return has;
}

export function CommentsPanel({ editor, comments, onChange, active, setActive, onNew }: {
  editor: Editor | null;
  comments: DocComment[];
  onChange: (list: DocComment[]) => void;
  active: string | null;
  setActive: (id: string | null) => void;
  /** Crear comentario sobre la selección (misma acción que el menú y Ctrl+Alt+M). */
  onNew: () => void;
}) {
  const hasSel = useHasSelection(editor);
  const [showResolved, setShowResolved] = useState(false);
  const [author, setAuthor] = useState(suiteAuthor);
  const [editingAuthor, setEditingAuthor] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const sorted = useMemo(() => [...comments].sort((a, b) => (a.orphan ? 1e9 : a.from) - (b.orphan ? 1e9 : b.from)), [comments]);
  const visible = sorted.filter((c) => showResolved || !c.resolved);
  const resolvedCount = comments.filter((c) => c.resolved).length;

  useEffect(() => {
    if (!active) return;
    listRef.current?.querySelector(`[data-card="${CSS.escape(active)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);

  const patch = (id: string, p: Partial<DocComment>) => onChange(comments.map((c) => (c.id === id ? { ...c, ...p } : c)));
  const remove = (id: string) => { onChange(comments.filter((c) => c.id !== id)); if (active === id) setActive(null); };
  const jump = (c: DocComment) => {
    setActive(c.id);
    if (!editor || c.orphan) return;
    editor.chain().setActiveComment(c.id).setTextSelection({ from: c.from, to: c.to }).scrollIntoView().run();
    const el = editor.view.dom.querySelector(`[data-comment-id="${CSS.escape(c.id)}"]`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  return (
    <div className="st-review">
      <div className="st-review-bar">
        <button type="button" className="st-action is-primary" disabled={!hasSel} title={hasSel ? tt("Comentar el texto seleccionado") : tt("Selecciona texto para comentarlo")} onClick={onNew}>
          <MessageSquarePlus /> {tt("Comentar")}
        </button>
        <span className="st-review-me" title={tt("Tu nombre en los comentarios")}>
          {editingAuthor ? (
            <input className="st-input" autoFocus defaultValue={author} aria-label={tt("Tu nombre")} onBlur={(e) => { setSuiteAuthor(e.target.value); setAuthor(suiteAuthor()); setEditingAuthor(false); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
          ) : (
            <button type="button" className="st-tool" onClick={() => setEditingAuthor(true)}><span className="st-avatar">{initials(author)}</span>{author}<Pencil /></button>
          )}
        </span>
      </div>
      {resolvedCount > 0 && (
        <label className="st-review-filter"><input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} /> {tt("Mostrar resueltos (")}{resolvedCount})</label>
      )}
      <div className="st-review-list" ref={listRef}>
        {visible.map((c) => (
          <CommentCard key={c.id} c={c} active={active === c.id} onPick={() => jump(c)} onPatch={(p) => patch(c.id, p)} onRemove={() => remove(c.id)} />
        ))}
        {!visible.length && (
          <p className="st-muted st-review-empty">
            {comments.length ? tt("Todos los comentarios están resueltos.") : tt("Selecciona un fragmento y pulsa «Comentar» para dejar una nota anclada al texto.")}
          </p>
        )}
      </div>
    </div>
  );
}

function CommentCard({ c, active, onPick, onPatch, onRemove }: { c: DocComment; active: boolean; onPick: () => void; onPatch: (p: Partial<DocComment>) => void; onRemove: () => void }) {
  const [editing, setEditing] = useState(!c.text);
  const [draft, setDraft] = useState(c.text);
  const [reply, setReply] = useState("");
  const [menu, setMenu] = useState(false);
  const finish = () => {
    const t = draft.trim();
    if (!t) { if (!c.text) onRemove(); else { setDraft(c.text); setEditing(false); } return; }
    onPatch({ text: t });
    setEditing(false);
  };
  const sendReply = () => {
    const t = reply.trim();
    if (!t) return;
    onPatch({ replies: [...c.replies, { id: uid(), author: suiteAuthor(), date: new Date().toISOString(), text: t }], resolved: false });
    setReply("");
  };
  return (
    <article data-card={c.id} className={`st-ccard${active ? " is-active" : ""}${c.resolved ? " is-resolved" : ""}`} onClick={onPick}>
      <header>
        <span className="st-avatar">{initials(c.author)}</span>
        <span className="st-ccard-who"><strong>{c.author}</strong><time dateTime={c.date}>{when(c.date)}</time></span>
        <button type="button" className="st-tool" title={c.resolved ? tt("Reabrir") : tt("Resolver")} aria-label={c.resolved ? tt("Reabrir") : tt("Resolver")} onClick={(e) => { e.stopPropagation(); onPatch({ resolved: !c.resolved }); }}>{c.resolved ? <Undo2 /> : <Check />}</button>
        <span className="relative">
          <button type="button" className="st-tool" aria-label={tt("Más acciones")} aria-expanded={menu} onClick={(e) => { e.stopPropagation(); setMenu(!menu); }}><MoreHorizontal /></button>
          {menu && (
            <span className="st-cmenu" onMouseLeave={() => setMenu(false)}>
              <button type="button" onClick={(e) => { e.stopPropagation(); setMenu(false); setEditing(true); }}><Pencil /> {tt("Editar")}</button>
              <button type="button" onClick={(e) => { e.stopPropagation(); setMenu(false); onRemove(); }}><Trash2 /> {tt("Eliminar")}</button>
            </span>
          )}
        </span>
      </header>
      <blockquote className={c.orphan ? "is-orphan" : ""} title={c.orphan ? tt("El texto comentado ya no está en el documento") : undefined}>
        {c.orphan ? tt("Texto eliminado: ") : ""}{c.quote.length > 140 ? `${c.quote.slice(0, 140)}…` : c.quote}
      </blockquote>
      {editing ? (
        <div onClick={(e) => e.stopPropagation()}>
          <textarea className="st-input w-full" rows={3} autoFocus value={draft} placeholder={tt("Escribe un comentario…")} aria-label={tt("Comentario")} onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) finish(); if (e.key === "Escape") { setDraft(c.text); if (!c.text) onRemove(); else setEditing(false); } }} />
          <div className="st-ccard-actions">
            <button type="button" className="st-tool" onClick={() => { setDraft(c.text); if (!c.text) onRemove(); else setEditing(false); }}>{tt("Cancelar")}</button>
            <button type="button" className="st-action is-primary" onClick={finish}>{c.text ? tt("Guardar") : tt("Comentar")}</button>
          </div>
        </div>
      ) : <p className="st-ccard-text">{c.text}</p>}
      {c.replies.map((r) => (
        <div key={r.id} className="st-creply">
          <span className="st-avatar is-small">{initials(r.author)}</span>
          <div><span className="st-ccard-who"><strong>{r.author}</strong><time dateTime={r.date}>{when(r.date)}</time></span><p>{r.text}</p></div>
        </div>
      ))}
      {active && !editing && !c.resolved && (
        <div className="st-creply-new" onClick={(e) => e.stopPropagation()}>
          <input className="st-input" value={reply} placeholder={tt("Responder…")} aria-label={tt("Responder")} onChange={(e) => setReply(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") sendReply(); }} />
        </div>
      )}
    </article>
  );
}

/* ------------------------------------------------------------------ versiones */


export function VersionsPanel({ versions, onSave, onRestore, onDelete, onRename, textOf, currentText, hint }: {
  versions: VersionMeta[];
  onSave: (name: string) => void;
  onRestore: (id: string) => void;
  onDelete: (id: string) => void;
  onRename: (id: string, name: string) => void;
  /** Texto plano de una versión, línea a línea (para comparar). */
  textOf: (id: string) => string;
  currentText: () => string;
  hint?: string;
}) {
  const [name, setName] = useState("");
  const [compare, setCompare] = useState<{ a: string; b: string } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const list = [...versions].reverse();
  const save = () => { onSave(name.trim() || `Versión ${versions.length + 1}`); setName(""); };
  return (
    <div className="st-review">
      <div className="st-review-bar">
        <input className="st-input flex-1" value={name} placeholder={tt("Versión {0}", versions.length + 1)} aria-label={tt("Nombre de la versión")} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") save(); }} />
        <button type="button" className="st-action is-primary" onClick={save}><Save /> {tt("Guardar")}</button>
      </div>
      <div className="st-review-list">
        <div className="st-vrow is-current"><span className="st-vdot" /><div className="flex-1"><strong>{tt("Documento actual")}</strong><span className="st-muted">{tt("Cambios sin versionar")}</span></div></div>
        {list.map((v) => (
          <div key={v.id} className={`st-vrow${v.auto ? " is-auto" : ""}`}>
            <span className="st-vdot" />
            <div className="min-w-0 flex-1">
              {renaming === v.id ? (
                <input className="st-input w-full" autoFocus defaultValue={v.name} aria-label={tt("Nuevo nombre")} onBlur={(e) => { onRename(v.id, e.target.value.trim() || v.name); setRenaming(null); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setRenaming(null); }} />
              ) : <strong onDoubleClick={() => setRenaming(v.id)} title={tt("Doble clic para renombrar")}>{v.name}</strong>}
              <span className="st-muted">{when(v.date)}{v.auto ? tt(" · automática") : ""}</span>
              <div className="st-vactions">
                <button type="button" className="st-tool" onClick={() => setCompare({ a: v.id, b: "" })}><GitCompare /> {tt("Comparar")}</button>
                <button type="button" className="st-tool" onClick={() => setConfirm(v.id)}><RotateCcw /> {tt("Restaurar")}</button>
                <button type="button" className="st-tool" title={tt("Renombrar")} aria-label={tt("Renombrar")} onClick={() => setRenaming(v.id)}><Pencil /></button>
                <button type="button" className="st-tool" title={tt("Eliminar versión")} aria-label={tt("Eliminar versión")} onClick={() => onDelete(v.id)}><Trash2 /></button>
              </div>
            </div>
          </div>
        ))}
        {!versions.length && <p className="st-muted st-review-empty">{hint ?? tt("Guarda versiones para comparar borradores o volver a uno anterior. Al abrir un documento se guarda una versión automática.")}</p>}
      </div>
      <Dialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent className="st-dialog max-w-md">
          <DialogTitle>{tt("¿Restaurar «")}{versions.find((v) => v.id === confirm)?.name}»?</DialogTitle>
          <DialogDescription>{tt("El estado actual se guarda antes como versión «Antes de restaurar», así que podrás volver a él.")}</DialogDescription>
          <div className="st-dialog-actions">
            <button type="button" className="st-action" onClick={() => setConfirm(null)}>{tt("Cancelar")}</button>
            <button type="button" className="st-action is-primary" onClick={() => { if (confirm) onRestore(confirm); setConfirm(null); }}>{tt("Restaurar")}</button>
          </div>
        </DialogContent>
      </Dialog>
      {compare && <CompareDialog versions={versions} pair={compare} setPair={setCompare} textOf={textOf} currentText={currentText} />}
    </div>
  );
}

function CompareDialog({ versions, pair, setPair, textOf, currentText }: { versions: VersionMeta[]; pair: { a: string; b: string }; setPair: (p: { a: string; b: string } | null) => void; textOf: (id: string) => string; currentText: () => string }) {
  const [all, setAll] = useState(false);
  const lines = useMemo(() => {
    const a = textOf(pair.a);
    const b = pair.b ? textOf(pair.b) : currentText();
    return diffText(a, b);
  }, [pair, textOf, currentText]);
  const added = lines.filter((l) => l.type === "added").length;
  const removed = lines.filter((l) => l.type === "removed").length;
  // Contexto: solo las líneas iguales junto a un cambio (salvo «ver todo»).
  const shown = all ? lines : lines.filter((l, i, a) => l.type !== "same" || a[i - 1]?.type !== "same" || a[i + 1]?.type !== "same");
  const sel = (value: string, onChange: (v: string) => void, withCurrent: boolean, label: string) => (
    <select className="st-select" value={value} aria-label={label} onChange={(e) => onChange(e.target.value)}>
      {withCurrent && <option value="">{tt("Documento actual")}</option>}
      {[...versions].reverse().map((v) => <option key={v.id} value={v.id}>{v.name} · {when(v.date)}</option>)}
    </select>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && setPair(null)}>
      <DialogContent className="st-dialog max-h-[85vh] max-w-3xl overflow-hidden flex flex-col">
        <DialogTitle>{tt("Comparar versiones")}</DialogTitle>
        <div className="st-compare-bar">
          {sel(pair.a, (a) => setPair({ ...pair, a }), false, "Versión anterior")}
          <span className="st-muted">{tt("frente a")}</span>
          {sel(pair.b, (b) => setPair({ ...pair, b }), true, "Versión posterior")}
          <span className="st-diff-stats"><span className="added">+{added}</span> <span className="removed">−{removed}</span></span>
          <label className="st-muted ml-auto flex items-center gap-1 text-xs"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> {tt("Ver todo")}</label>
        </div>
        <div className="st-diff">
          {!added && !removed && <p className="st-muted">{tt("No hay diferencias de texto.")}</p>}
          {(added || removed) ? shown.map((d, i) => {
            const gap = !all && i > 0 && d.type === "same" && shown[i - 1]?.type === "same" && (d.lineA ?? 0) - (shown[i - 1]?.lineA ?? 0) > 1;
            return (
              <div key={i}>
                {gap && <div className="gap">⋯</div>}
                <div className={d.type}><span className="mark">{d.type === "added" ? "+" : d.type === "removed" ? "−" : " "}</span>{d.text || " "}</div>
              </div>
            );
          }) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

