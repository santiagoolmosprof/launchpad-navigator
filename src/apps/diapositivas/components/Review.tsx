/** Panel de revisión de Clara: comentarios, historial de versiones, ortografía y accesibilidad. */
import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Check, CircleAlert, MessageSquarePlus, RotateCcw, Save, Trash2, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { tt } from "@/suite/i18n";
import { setSuiteAuthor, suiteAuthor } from "@/suite/review/comments";
import { addToDictionary, checkWords, ignoreWord, isWrong, onSpellChange, suggestions, words } from "@/suite/spell/spell";
import { elId, plain, slideTitle, type Deck, type DeckVersion, type El, type Slide, type SlideComment } from "../lib/model";
import { replace } from "../lib/find";
import { checkDeck, readingOrder, type Issue } from "../lib/a11y";

export type ReviewTab = "comments" | "versions" | "spell" | "a11y";
type P = { deck: Deck; ci: number; selEl: El | null; tab: ReviewTab; setTab: (t: ReviewTab) => void; onGo: (si: number, el?: string) => void; editDeck: (f: (d: Deck) => Deck) => void; onClose: () => void };

const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(document.documentElement.lang || undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };

const KIND_NAME: Record<string, () => string> = { shape: () => tt("Forma"), line: () => tt("Línea"), chart: () => tt("Gráfico"), table: () => tt("Tabla"), media: () => tt("Vídeo o audio"), embed: () => tt("Incrustación"), group: () => tt("Grupo"), text: () => tt("Texto"), image: () => tt("Imagen") };

export function ReviewPanel(p: P) {
  const open = p.deck.comments?.filter((c) => !c.done).length ?? 0;
  return (
    <aside className="cl-review no-print" aria-label={tt("Revisión")}>
      <header><h2>{tt("Revisión")}</h2><button type="button" className="st-tool" onClick={p.onClose} aria-label={tt("Cerrar")}><X size={14} /></button></header>
      <div className="cl-tabs" role="tablist">
        {([["comments", tt("Comentarios")], ["versions", tt("Versiones")], ["spell", tt("Ortografía")], ["a11y", tt("Accesibilidad")]] as const).map(([id, l]) => (
          <button key={id} type="button" role="tab" aria-selected={p.tab === id} className={p.tab === id ? "is-on" : ""} onClick={() => p.setTab(id)}>{l}{id === "comments" && open > 0 && <span className="cl-rv-count">{open}</span>}</button>
        ))}
      </div>
      <div className="cl-review-body">
        {p.tab === "comments" && <Comments {...p} />}
        {p.tab === "versions" && <Versions {...p} />}
        {p.tab === "spell" && <Spelling {...p} />}
        {p.tab === "a11y" && <Access {...p} />}
      </div>
    </aside>
  );
}

/* ───────────── Comentarios ───────────── */

function Comments({ deck, ci, selEl, onGo, editDeck }: P) {
  const [text, setText] = useState("");
  const [scope, setScope] = useState<"slide" | "all">("slide");
  const [showDone, setShowDone] = useState(false);
  const [author, setAuthor] = useState(suiteAuthor);
  const slide = deck.slides[ci];
  const list = (deck.comments ?? []).filter((c) => (scope === "all" || c.slide === slide?.id) && (showDone || !c.done));
  const idx = (id: string) => deck.slides.findIndex((s) => s.id === id);
  const put = (f: (l: SlideComment[]) => SlideComment[]) => editDeck((d) => { const l = f(d.comments ?? []); return { ...d, comments: l.length ? l : undefined }; });
  const add = () => {
    if (!text.trim() || !slide) return;
    put((l) => [...l, { id: elId(), slide: slide.id, el: selEl?.id, author: suiteAuthor(), date: new Date().toISOString(), text: text.trim() }]);
    setText("");
  };
  return <>
    <div className="cl-rv-author"><span>{tt("Firmas como")}</span><input className="st-input" value={author} onChange={(e) => setAuthor(e.target.value)} onBlur={() => setSuiteAuthor(author)} aria-label={tt("Tu nombre")} /></div>
    <textarea className="st-input cl-rv-new" rows={3} value={text} placeholder={selEl ? tt("Comentario sobre el elemento seleccionado…") : tt("Comentario sobre esta diapositiva…")} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) add(); }} />
    <div className="cl-row"><button type="button" className="st-action is-primary" disabled={!text.trim()} onClick={add}><MessageSquarePlus size={13} /> {tt("Comentar")}</button></div>
    <div className="cl-row cl-seg" role="group" aria-label={tt("Qué comentarios ver")}>
      <button type="button" className={scope === "slide" ? "is-on" : ""} onClick={() => setScope("slide")}>{tt("Esta diapositiva")}</button>
      <button type="button" className={scope === "all" ? "is-on" : ""} onClick={() => setScope("all")}>{tt("Todas")}</button>
    </div>
    <label className="cl-check"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> {tt("Mostrar los resueltos")}</label>
    {!list.length && <p className="cl-hint">{tt("No hay comentarios.")}</p>}
    {list.map((c) => <CommentCard key={c.id} c={c} n={idx(c.slide) + 1} el={deck.slides[idx(c.slide)]?.els.find((e) => e.id === c.el)} onGo={() => onGo(idx(c.slide), c.el)} put={put} />)}
  </>;
}

function CommentCard({ c, n, el, onGo, put }: { c: SlideComment; n: number; el?: El; onGo: () => void; put: (f: (l: SlideComment[]) => SlideComment[]) => void }) {
  const [reply, setReply] = useState("");
  const patch = (x: Partial<SlideComment>) => put((l) => l.map((y) => (y.id === c.id ? { ...y, ...x } : y)));
  return (
    <article className={`cl-rv-card${c.done ? " is-done" : ""}`}>
      <header>
        <b>{c.author}</b><time>{when(c.date)}</time>
        <button type="button" className="st-tool" title={c.done ? tt("Reabrir") : tt("Resolver")} onClick={() => patch({ done: !c.done || undefined })}>{c.done ? <RotateCcw size={13} /> : <Check size={13} />}</button>
        <button type="button" className="st-tool" title={tt("Eliminar")} onClick={() => put((l) => l.filter((y) => y.id !== c.id))}><Trash2 size={13} /></button>
      </header>
      <button type="button" className="cl-rv-where" onClick={onGo}>{tt("Diapositiva {0}", n)}{el ? ` · ${("name" in el && el.name) || ("html" in el && el.kind !== "embed" ? plain(el.html ?? "").slice(0, 28) : "") || tt("elemento")}` : ""}</button>
      <p>{c.text}</p>
      {c.replies?.map((r) => <div key={r.id} className="cl-rv-reply"><b>{r.author}</b> <time>{when(r.date)}</time><p>{r.text}</p></div>)}
      {!c.done && <input className="st-input" value={reply} placeholder={tt("Responder…")} aria-label={tt("Responder")} onChange={(e) => setReply(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && reply.trim()) { patch({ replies: [...(c.replies ?? []), { id: elId(), author: suiteAuthor(), date: new Date().toISOString(), text: reply.trim() }] }); setReply(""); } }} />}
    </article>
  );
}

/* ───────────── Versiones ───────────── */

/** Lo que guarda una versión: todo menos el historial, los comentarios y la sala de colaboración. */
export function snapshot(d: Deck): string {
  const { versions: _v, comments: _c, collab: _k, updatedAt: _u, ...rest } = d;
  void _v; void _c; void _k; void _u;
  return JSON.stringify(rest);
}
export function makeVersion(d: Deck, name: string, auto = false): DeckVersion {
  return { id: elId(), name, date: new Date().toISOString(), auto: auto || undefined, data: snapshot(d) };
}

function Versions({ deck, editDeck }: P) {
  const [name, setName] = useState("");
  const list = [...(deck.versions ?? [])].reverse();
  const cur = useMemo(() => JSON.parse(snapshot(deck)) as Deck, [deck]);
  const diff = (v: DeckVersion) => {
    try {
      const old = JSON.parse(v.data) as Deck;
      const a = new Map(old.slides.map((s) => [s.id, JSON.stringify(s)]));
      const changed = cur.slides.filter((s) => a.has(s.id) && a.get(s.id) !== JSON.stringify(s)).length;
      const added = cur.slides.filter((s) => !a.has(s.id)).length, removed = old.slides.filter((s) => !cur.slides.some((x) => x.id === s.id)).length;
      return !changed && !added && !removed ? tt("Igual que ahora") : [changed && tt("{0} cambiadas", changed), added && tt("{0} nuevas desde entonces", added), removed && tt("{0} borradas desde entonces", removed)].filter(Boolean).join(" · ");
    } catch { return ""; }
  };
  const restore = (v: DeckVersion) => {
    if (!window.confirm(tt("¿Restaurar «{0}»? La presentación actual se guarda antes como versión.", v.name))) return;
    editDeck((d) => {
      const back = makeVersion(d, tt("Antes de restaurar «{0}»", v.name), true);
      const old = JSON.parse(v.data) as Deck;
      return { ...old, id: d.id, versions: [...(d.versions ?? []), back], comments: d.comments, collab: d.collab, title: d.title };
    });
    toast.success(tt("Versión restaurada."));
  };
  const size = (v: DeckVersion) => `${Math.max(1, Math.round(v.data.length / 1024))} KB`;
  return <>
    <div className="cl-row"><input className="st-input" value={name} placeholder={tt("Nombre de la versión")} aria-label={tt("Nombre de la versión")} onChange={(e) => setName(e.target.value)} />
      <button type="button" className="st-action is-primary" onClick={() => { editDeck((d) => ({ ...d, versions: [...(d.versions ?? []), makeVersion(d, name.trim() || tt("Versión del {0}", when(new Date().toISOString())))] })); setName(""); }}><Save size={13} /> {tt("Guardar")}</button></div>
    <p className="cl-hint">{tt("Clara guarda también una versión automática cada 30 minutos de trabajo (las 10 últimas).")}</p>
    {!list.length && <p className="cl-hint">{tt("Aún no hay versiones.")}</p>}
    {list.map((v) => (
      <article key={v.id} className="cl-rv-card">
        <header><b>{v.name}</b>{v.auto && <em className="cl-rv-tag">{tt("auto")}</em>}
          <button type="button" className="st-tool" title={tt("Restaurar")} onClick={() => restore(v)}><RotateCcw size={13} /></button>
          <button type="button" className="st-tool" title={tt("Eliminar")} onClick={() => editDeck((d) => ({ ...d, versions: d.versions?.filter((x) => x.id !== v.id) }))}><Trash2 size={13} /></button></header>
        <p className="cl-hint">{when(v.date)} · {size(v)} · {diff(v)}</p>
      </article>
    ))}
  </>;
}

/* ───────────── Ortografía ───────────── */

function deckWords(deck: Deck): Map<string, Set<number>> {
  const m = new Map<string, Set<number>>();
  const add = (txt: string, si: number) => { for (const { word } of words(txt)) { if (!m.has(word)) m.set(word, new Set()); m.get(word)!.add(si); } };
  deck.slides.forEach((s, si) => {
    for (const e of s.els) {
      if ((e.kind === "text" || e.kind === "shape") && e.html) add(plain(e.html), si);
      if (e.kind === "table") e.rows.flat().forEach((c) => add(c, si));
    }
    if (s.notes) add(s.notes, si);
  });
  return m;
}

function Spelling({ deck, onGo, editDeck }: P) {
  const [, force] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [sugs, setSugs] = useState<string[]>([]);
  const [busy, setBusy] = useState(true);
  const all = useMemo(() => deckWords(deck), [deck]);
  useEffect(() => onSpellChange(() => force((n) => n + 1)), []);
  useEffect(() => { setBusy(true); void checkWords(all.keys()).then(() => setBusy(false)); }, [all]);
  const wrong = [...all.entries()].filter(([w]) => isWrong(w)).sort((a, b) => a[0].localeCompare(b[0]));
  const pick = (w: string) => { setOpen(w === open ? null : w); setSugs([]); if (w !== open) void suggestions(w).then((s) => setSugs(s.slice(0, 6))); };
  const fix = (w: string, rep: string) => { editDeck((d) => replace(d, w, rep, { matchCase: true, wholeWord: true })); setOpen(null); };
  return <>
    {busy && <p className="cl-hint">{tt("Revisando…")}</p>}
    {!busy && !wrong.length && <p className="cl-rv-ok"><Check size={14} /> {tt("No hay faltas en los textos, las tablas ni las notas.")}</p>}
    {wrong.map(([w, slides]) => (
      <div key={w} className={`cl-rv-word${open === w ? " is-open" : ""}`}>
        <button type="button" className="cl-rv-w" onClick={() => pick(w)}><u>{w}</u><span>{tt("diap. {0}", [...slides].map((i) => i + 1).join(", "))}</span></button>
        {open === w && <div className="cl-rv-fix">
          {sugs.length ? sugs.map((s) => <button key={s} type="button" className="cl-small" onClick={() => fix(w, s)}>{s}</button>) : <span className="cl-hint">{tt("Sin sugerencias")}</span>}
          <div className="cl-row">
            <button type="button" className="cl-link" onClick={() => onGo([...slides][0])}>{tt("Ir")}</button>
            <button type="button" className="cl-link" onClick={() => addToDictionary(w)}>{tt("Añadir al diccionario")}</button>
            <button type="button" className="cl-link" onClick={() => ignoreWord(w)}>{tt("Ignorar")}</button>
          </div>
        </div>}
      </div>
    ))}
    <p className="cl-hint">{tt("Al escribir en una diapositiva, el navegador también subraya las faltas.")}</p>
  </>;
}

/* ───────────── Accesibilidad ───────────── */

function Access({ deck, ci, onGo, editDeck }: P) {
  const issues = useMemo(() => checkDeck(deck), [deck]);
  const slide = deck.slides[ci];
  const setEl = (si: number, id: string, f: (e: El) => El) => editDeck((d) => ({ ...d, slides: d.slides.map((s, j) => (j === si ? { ...s, els: s.els.map((e) => (e.id === id ? f(e) : e)) } : s)) }));
  return <>
    {!issues.length ? <p className="cl-rv-ok"><Check size={14} /> {tt("No se han encontrado problemas.")}</p> : <p className="cl-hint">{tt("{0} avisos. Corrígelos aquí mismo o ve al elemento.", issues.length)}</p>}
    {issues.map((it) => <IssueRow key={it.id} it={it} deck={deck} onGo={onGo} setEl={setEl} />)}
    {slide && <ReadOrder slide={slide} si={ci} editDeck={editDeck} />}
  </>;
}

function IssueRow({ it, deck, onGo, setEl }: { it: Issue; deck: Deck; onGo: P["onGo"]; setEl: (si: number, id: string, f: (e: El) => El) => void }) {
  const el = it.el ? deck.slides[it.si]?.els.find((e) => e.id === it.el) : undefined;
  const [v, setV] = useState("");
  return (
    <div className={`cl-rv-issue is-${it.level}`}>
      <div className="cl-rv-issue-head">{it.level === "error" ? <CircleAlert size={14} /> : <TriangleAlert size={14} />}<span>{it.msg}</span><button type="button" className="cl-link" onClick={() => onGo(it.si, it.el)}>{tt("Diap. {0}", it.si + 1)}</button></div>
      {el && (it.kind === "alt" || it.kind === "desc") && (
        <div className="cl-row">
          <input className="st-input" value={v} placeholder={it.kind === "alt" ? tt("Describe la imagen…") : tt("Describe qué muestra…")} onChange={(e) => setV(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && v.trim()) setEl(it.si, el.id, (x) => (it.kind === "alt" && x.kind === "image" ? { ...x, alt: v.trim() } : { ...x, desc: v.trim() })); }} />
          <button type="button" className="cl-small" disabled={!v.trim()} onClick={() => setEl(it.si, el.id, (x) => (it.kind === "alt" && x.kind === "image" ? { ...x, alt: v.trim() } : { ...x, desc: v.trim() }))}>{tt("Poner")}</button>
          <button type="button" className="cl-small" title={tt("Es solo decoración: los lectores de pantalla lo saltan")} onClick={() => setEl(it.si, el.id, (x) => ({ ...x, decorative: true }))}>{tt("Decorativo")}</button>
        </div>
      )}
    </div>
  );
}

function ReadOrder({ slide, si, editDeck }: { slide: Slide; si: number; editDeck: P["editDeck"] }) {
  const order = readingOrder(slide);
  const move = (i: number, d: number) => {
    const ids = order.map((e) => e.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    editDeck((dk) => ({ ...dk, slides: dk.slides.map((s, k) => (k === si ? { ...s, readOrder: ids } : s)) }));
  };
  const name = (e: El) => (e.kind === "image" ? e.alt || tt("Imagen") : ("name" in e && e.name) || ("html" in e && e.html && e.kind !== "embed" ? plain(e.html).slice(0, 34) : "") || e.desc || KIND_NAME[e.kind]?.() || tt("Elemento"));
  return (
    <section className="cl-rv-order">
      <h3>{tt("Orden de lectura · diapositiva {0}", si + 1)}</h3>
      <p className="cl-hint">{tt("Es el orden en que un lector de pantalla recorre «{0}». Los elementos decorativos no aparecen.", slideTitle(slide) || tt("esta diapositiva"))}</p>
      <ol>{order.map((e, i) => <li key={e.id}><span>{name(e)}</span>
        <button type="button" className="st-tool" disabled={i === 0} onClick={() => move(i, -1)} aria-label={tt("Antes")}><ArrowUp size={12} /></button>
        <button type="button" className="st-tool" disabled={i === order.length - 1} onClick={() => move(i, 1)} aria-label={tt("Después")}><ArrowDown size={12} /></button></li>)}</ol>
      {slide.readOrder && <button type="button" className="cl-link" onClick={() => editDeck((dk) => ({ ...dk, slides: dk.slides.map((s, k) => (k === si ? { ...s, readOrder: undefined } : s)) }))}>{tt("Volver al orden de las capas")}</button>}
    </section>
  );
}
