import type { CollabSession } from "@/suite/collab/session";
import type { Deck, Slide, ThemeId } from "./model";

/**
 * Colaboración en Clara sobre el Y.Doc de la sala (la misma sesión que el resto de apps).
 * Cada diapositiva se guarda entera en el Y.Map «slides» (gana el último cambio de cada una) y
 * el orden, el título y el tema en «deck». La selección de cada persona va en la presencia.
 */
const LOCAL = "clara-local";
const json = (v: unknown) => JSON.stringify(v ?? null);

export interface ClaraCollab { push(d: Deck): void; select(slideId: string, ids: string[]): void; destroy(): void }

export function startClaraCollab(session: CollabSession, host: boolean, deck: () => Deck | null, apply: (d: Deck) => void): ClaraCollab {
  const { ydoc } = session;
  const meta = ydoc.getMap<string>("deck");
  const slides = ydoc.getMap<string>("slides");
  const last = { meta: new Map<string, string>(), slides: new Map<string, string>() };
  let ready = false;

  const push = (d: Deck) => {
    if (!ready) return;
    ydoc.transact(() => {
      for (const [k, v] of [["order", json(d.slides.map((s) => s.id))], ["title", json(d.title)], ["theme", json(d.theme)]] as const) if (last.meta.get(k) !== v) { last.meta.set(k, v); meta.set(k, v); }
      for (const s of d.slides) { const j = json(s); if (last.slides.get(s.id) !== j) { last.slides.set(s.id, j); slides.set(s.id, j); } }
      for (const id of [...last.slides.keys()]) if (!d.slides.some((s) => s.id === id)) { last.slides.delete(id); slides.delete(id); }
    }, LOCAL);
  };
  const pull = () => {
    const d = deck();
    const order = JSON.parse(meta.get("order") ?? "null") as string[] | null;
    if (!d || !order) return;
    const out: Slide[] = [];
    for (const id of order) { const j = slides.get(id); if (j) { last.slides.set(id, j); out.push(JSON.parse(j) as Slide); } }
    if (!out.length) return;
    for (const k of ["order", "title", "theme"]) { const v = meta.get(k); if (v !== undefined) last.meta.set(k, v); }
    apply({ ...d, slides: out, title: (JSON.parse(meta.get("title") ?? "null") as string | null) ?? d.title, theme: (JSON.parse(meta.get("theme") ?? "null") as ThemeId | null) ?? d.theme });
  };
  let queued = false;
  const onRemote = (_e: unknown, tr: { origin: unknown }) => {
    if (tr.origin === LOCAL || !ready || queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; pull(); });
  };
  meta.observe(onRemote);
  slides.observe(onRemote);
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
    destroy() { meta.unobserve(onRemote); slides.unobserve(onRemote); },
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
