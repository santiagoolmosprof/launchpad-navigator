import type * as Y from "yjs";
import type { CollabSession } from "@/suite/collab/session";
import type { CellData, Rect, Sheet, Workbook } from "./model";

/**
 * Colaboración en Cajal sobre el Y.Doc de la sala (la misma sesión que Pardo y Lope).
 * - Cada hoja tiene un Y.Map de celdas («cells:<id>»): clave «fila,columna» → celda en JSON.
 *   Dos personas que escriben en celdas distintas no se pisan; en la misma celda gana la última.
 * - El resto de cada hoja (nombre, anchos, combinaciones, filtros, gráficos…) va en «sheets»,
 *   y el orden de las hojas, el título y los nombres del libro en «book».
 * - La selección de cada persona se comparte con el estado de presencia (awareness).
 */
const LOCAL = "cajal-local";
type Meta = Omit<Sheet, "cells">;

const json = (v: unknown) => JSON.stringify(v ?? null);

export interface CajalCollab {
  /** Subir los cambios del libro local. */
  push(book: Workbook): void;
  /** Compartir la selección propia. */
  select(sheetId: string, rect: Rect): void;
  destroy(): void;
}

export function startCajalCollab(session: CollabSession, host: boolean, book: () => Workbook | null, apply: (b: Workbook) => void): CajalCollab {
  const { ydoc } = session;
  const bookMap = ydoc.getMap<string>("book");
  const sheetMap = ydoc.getMap<string>("sheets");
  const cellMaps = new Map<string, Y.Map<string>>();
  const cells = (id: string) => { let m = cellMaps.get(id); if (!m) { m = ydoc.getMap<string>(`cells:${id}`); cellMaps.set(id, m); m.observe(onRemote); } return m; };
  /** Lo último que se subió o se recibió, para subir solo lo que cambia. */
  const last = { book: new Map<string, string>(), meta: new Map<string, string>(), cells: new Map<string, Map<string, string>>() };
  let ready = false;

  const push = (b: Workbook) => {
    if (!ready) return;
    ydoc.transact(() => {
      const order = json(b.sheets.map((s) => s.id)), title = json(b.title), names = json(b.names ?? {});
      for (const [k, v] of [["order", order], ["title", title], ["names", names]] as const) if (last.book.get(k) !== v) { last.book.set(k, v); bookMap.set(k, v); }
      for (const s of b.sheets) {
        const { cells: data, ...meta } = s;
        const mj = json(meta);
        if (last.meta.get(s.id) !== mj) { last.meta.set(s.id, mj); sheetMap.set(s.id, mj); }
        const prev = last.cells.get(s.id) ?? new Map<string, string>();
        const next = new Map<string, string>();
        const ym = cells(s.id);
        for (const [k, c] of Object.entries(data)) { const j = json(c); next.set(k, j); if (prev.get(k) !== j) ym.set(k, j); }
        for (const k of prev.keys()) if (!next.has(k)) ym.delete(k);
        last.cells.set(s.id, next);
      }
      // hojas eliminadas
      for (const id of [...last.meta.keys()]) if (!b.sheets.some((s) => s.id === id)) { last.meta.delete(id); last.cells.delete(id); sheetMap.delete(id); cells(id).clear(); }
    }, LOCAL);
  };

  /** Rehace el libro a partir del Y.Doc (manteniendo lo local que la sala no tiene). */
  const pull = () => {
    const b = book();
    if (!b) return;
    const order = JSON.parse(bookMap.get("order") ?? "null") as string[] | null;
    if (!order) return;
    const sheets: Sheet[] = [];
    for (const id of order) {
      const mj = sheetMap.get(id);
      if (!mj) continue;
      const meta = JSON.parse(mj) as Meta;
      const data: Record<string, CellData> = {};
      const snap = new Map<string, string>();
      cells(id).forEach((v, k) => { data[k] = JSON.parse(v) as CellData; snap.set(k, v); });
      last.meta.set(id, mj);
      last.cells.set(id, snap);
      sheets.push({ ...meta, id, cells: data });
    }
    if (!sheets.length) return;
    const title = JSON.parse(bookMap.get("title") ?? "null") as string | null;
    const names = JSON.parse(bookMap.get("names") ?? "{}") as Record<string, string>;
    for (const k of ["order", "title", "names"]) { const v = bookMap.get(k); if (v !== undefined) last.book.set(k, v); }
    apply({ ...b, title: title ?? b.title, names: Object.keys(names).length ? names : undefined, sheets, active: Math.min(b.active, sheets.length - 1) });
  };

  let queued = false;
  function onRemote(_e: unknown, tr: Y.Transaction) {
    if (tr.origin === LOCAL || !ready || queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; pull(); });
  }
  bookMap.observe(onRemote);
  sheetMap.observe(onRemote);

  void session.ready.then(() => {
    ready = true;
    const b = book();
    if (!bookMap.get("order")) { if (host && b) push(b); }
    else pull();
  });

  const select = (sheetId: string, rect: Rect) => {
    const cur = session.awareness.getLocalState()?.sel as { sheet: string; rect: Rect } | undefined;
    if (cur && cur.sheet === sheetId && json(cur.rect) === json(rect)) return;
    session.awareness.setLocalStateField("sel", { sheet: sheetId, rect });
  };

  return {
    push,
    select,
    destroy() {
      bookMap.unobserve(onRemote);
      sheetMap.unobserve(onRemote);
      for (const m of cellMaps.values()) m.unobserve(onRemote);
    },
  };
}

/** Selecciones de las demás personas en la hoja indicada. */
export function othersOn(session: CollabSession | null, sheetId: string, si: number) {
  if (!session) return [];
  const out: { name: string; color: string; sel: Rect; sheet: number }[] = [];
  session.awareness.getStates().forEach((st, id) => {
    if (id === session.ydoc.clientID) return;
    const sel = st.sel as { sheet: string; rect: Rect } | undefined;
    const user = st.user as { name: string; color: string } | undefined;
    if (sel && user && sel.sheet === sheetId) out.push({ name: user.name, color: user.color, sel: sel.rect, sheet: si });
  });
  return out;
}
