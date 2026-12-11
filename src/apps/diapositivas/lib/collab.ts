import type { CollabSession } from "@/suite/collab/session";
import type { Deck, DeckFont, El, Footer, Master, Slide, Theme } from "./model";

/**
 * Colaboración en Clara sobre el Y.Doc de la sala (la misma sesión que el resto de apps).
 * - «deck»: orden de las diapositivas, título, tema, tema propio, pie, repetición, tamaño, patrón y fuentes.
 * - «slides»: cada diapositiva sin sus elementos (fondo, notas, transición…) más el orden de sus elementos.
 * - «els»: cada elemento por separado, con la clave «diapositiva/elemento».
 * Así, dos personas que tocan elementos distintos de la misma diapositiva no se pisan; solo gana el
 * último cambio cuando editan el mismo elemento. Un elemento que alguien añade a la vez que otra
 * persona reordena la diapositiva no se pierde: se coloca al final.
 */
const LOCAL = "clara-local";
const json = (v: unknown) => JSON.stringify(v ?? null);
const META = ["order", "title", "theme", "custom", "footer", "loop", "size", "dims", "master", "masters", "fonts", "sections", "comments"] as const;

type Shell = Omit<Slide, "els"> & { els: string[] };

export interface ClaraCollab { push(d: Deck): void; select(slideId: string, ids: string[]): void; destroy(): void }

export function startClaraCollab(session: CollabSession, host: boolean, deck: () => Deck | null, apply: (d: Deck) => void): ClaraCollab {
  const { ydoc } = session;
  const meta = ydoc.getMap<string>("deck");
  const slides = ydoc.getMap<string>("slides");
  const els = ydoc.getMap<string>("els");
  const last = { meta: new Map<string, string>(), slides: new Map<string, string>(), els: new Map<string, string>() };
  let ready = false;

  const sync = (map: Map<string, string>, y: { set(k: string, v: string): void; delete(k: string): void }, k: string, v: string) => { if (map.get(k) !== v) { map.set(k, v); y.set(k, v); } };
  const push = (d: Deck) => {
    if (!ready) return;
    ydoc.transact(() => {
      const m: Record<(typeof META)[number], unknown> = { order: d.slides.map((s) => s.id), title: d.title, theme: d.theme, custom: d.custom, footer: d.footer, loop: d.loop, size: d.size, dims: d.dims, master: d.master, masters: d.masters, fonts: d.fonts, sections: d.sections, comments: d.comments };
      for (const k of META) sync(last.meta, meta, k, json(m[k]));
      const keep = new Set<string>();
      for (const s of d.slides) {
        const { els: list, ...rest } = s;
        sync(last.slides, slides, s.id, json({ ...rest, els: list.map((e) => e.id) } satisfies Shell));
        for (const e of list) { const k = `${s.id}/${e.id}`; keep.add(k); sync(last.els, els, k, json(e)); }
      }
      for (const id of [...last.slides.keys()]) if (!d.slides.some((s) => s.id === id)) { last.slides.delete(id); slides.delete(id); }
      for (const k of [...last.els.keys()]) if (!keep.has(k)) { last.els.delete(k); els.delete(k); }
    }, LOCAL);
  };
  const pull = () => {
    const d = deck();
    const order = JSON.parse(meta.get("order") ?? "null") as string[] | null;
    if (!d || !order) return;
    const bySlide = new Map<string, Map<string, string>>();
    last.els.clear();
    els.forEach((v, k) => {
      last.els.set(k, v);
      const [sid, eid] = k.split("/");
      if (!bySlide.has(sid)) bySlide.set(sid, new Map());
      bySlide.get(sid)!.set(eid, v);
    });
    const out: Slide[] = [];
    for (const id of order) {
      const j = slides.get(id);
      if (!j) continue;
      last.slides.set(id, j);
      const sh = JSON.parse(j) as Shell;
      const pool = bySlide.get(id) ?? new Map<string, string>();
      const ids = [...sh.els.filter((e) => pool.has(e)), ...[...pool.keys()].filter((e) => !sh.els.includes(e))];
      out.push({ ...sh, els: ids.map((e) => JSON.parse(pool.get(e)!) as El) });
    }
    if (!out.length) return;
    const val = <T,>(k: string): T | undefined => { const v = meta.get(k); if (v === undefined) return undefined; last.meta.set(k, v); return (JSON.parse(v) as T | null) ?? undefined; };
    last.meta.set("order", meta.get("order")!);
    apply({ ...d, slides: out, title: val<string>("title") ?? d.title, theme: val<Deck["theme"]>("theme") ?? d.theme, custom: val<Theme>("custom"), footer: val<Footer>("footer"), loop: val<boolean>("loop"), size: val<Deck["size"]>("size"), dims: val<Deck["dims"]>("dims"), master: val<Master>("master"), masters: val<Deck["masters"]>("masters"), fonts: val<DeckFont[]>("fonts"), sections: val<Deck["sections"]>("sections"), comments: val<Deck["comments"]>("comments") });
  };
  let queued = false;
  const onRemote = (_e: unknown, tr: { origin: unknown }) => {
    if (tr.origin === LOCAL || !ready || queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; pull(); });
  };
  meta.observe(onRemote);
  slides.observe(onRemote);
  els.observe(onRemote);
  void session.ready.then(() => {
    ready = true;
    const d = deck();
    if (!meta.get("order")) { if (host && d) push(d); } else pull();
  });
  return {
    push,
    select(slideId, ids) {
      const cur = session.awareness.getLocalState()?.clara as { slide: string; ids: string[] } | undefined;
      if (cur && cur.slide === slideId && json(cur.ids) === json(ids)) return;
      session.awareness.setLocalStateField("clara", { slide: slideId, ids });
    },
    destroy() { meta.unobserve(onRemote); slides.unobserve(onRemote); els.unobserve(onRemote); },
  };
}

export function othersOn(session: CollabSession | null, slideId: string) {
  if (!session) return [];
  const out: { name: string; color: string; ids: string[]; slide: string }[] = [];
  session.awareness.getStates().forEach((st, id) => {
    if (id === session.ydoc.clientID) return;
    const c = st.clara as { slide: string; ids: string[] } | undefined;
    const user = st.user as { name: string; color: string } | undefined;
    if (c && user) out.push({ name: user.name, color: user.color, ids: c.slide === slideId ? c.ids : [], slide: c.slide });
  });
  return out;
}
