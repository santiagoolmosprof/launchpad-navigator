import * as Y from "yjs";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";
import { del as idbDel, get as idbGet, set as idbSet } from "idb-keyval";
import { suiteAuthor } from "../review/comments";

/**
 * Colaboración en tiempo real de la suite (Folio y Guion), sobre Yjs.
 *
 * Cada documento compartido es una «sala» con un Y.Doc:
 * - se guarda en este navegador (IndexedDB), para que al volver a abrirlo siga siendo el mismo
 *   documento de Yjs y se mezcle bien con los cambios de los demás;
 * - se sincroniza con las demás pestañas y ventanas de este navegador (BroadcastChannel);
 * - y, si se indica un servidor (protocolo y-websocket; hay uno en server/collab-server.mjs),
 *   con cualquier persona que abra el enlace.
 */
export interface CollabUser { name: string; color: string; clientId: number; self: boolean }
export interface CollabStatus {
  /** Ya se ha intentado sincronizar (con el servidor, o con las pestañas abiertas). */
  synced: boolean;
  /** Estado de la conexión con el servidor; «local» si no hay servidor. */
  server: "local" | "connecting" | "connected" | "disconnected";
  users: CollabUser[];
}
export interface CollabSession {
  room: string;
  server: string;
  ydoc: Y.Doc;
  awareness: Awareness;
  /** Lo que necesita la extensión de cursores de TipTap. */
  provider: { awareness: Awareness };
  /** El documento de Yjs no tenía nada guardado en este navegador al abrirse. */
  fresh: boolean;
  ready: Promise<void>;
  status(): CollabStatus;
  subscribe(f: () => void): () => void;
  destroy(): void;
}

const COLORS = ["#e11d48", "#2563eb", "#16a34a", "#d97706", "#7c3aed", "#0891b2", "#db2777", "#65a30d"];
export function userColor(name: string) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length]!;
}

export const newRoomId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 18);
const storeKey = (room: string) => `atelier:yjs:${room}`;
export const forgetRoom = (room: string) => idbDel(storeKey(room));

const SERVER_KEY = "atelier:collab-server";
export const defaultServer = () => (typeof localStorage === "undefined" ? "" : localStorage.getItem(SERVER_KEY) ?? "");
export const setDefaultServer = (url: string) => localStorage.setItem(SERVER_KEY, url.trim());

/** Enlace para invitar: abre la app con la sala (y el servidor, si lo hay). */
export function inviteLink(kind: "folio" | "guion" | "hojas" | "diapositivas", room: string, server: string) {
  const url = new URL(`/${kind}`, window.location.origin);
  url.searchParams.set("room", room);
  if (server) url.searchParams.set("server", server);
  return url.toString();
}

/** Lee `?room=` (y `?server=`) de la URL y los quita para que recargar no vuelva a unirse. */
export function takeRoomParam(): { room: string; server: string } | null {
  const url = new URL(window.location.href);
  const room = url.searchParams.get("room");
  if (!room || !/^[\w-]{6,64}$/.test(room)) return null;
  const server = url.searchParams.get("server") ?? "";
  url.searchParams.delete("room"); url.searchParams.delete("server");
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  return { room, server: /^wss?:\/\//.test(server) ? server : "" };
}

/** Qué documento local corresponde a cada sala (para volver a abrirlo desde el enlace). */
const ROOMS_KEY = "atelier:rooms";
const rooms = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(ROOMS_KEY) ?? "{}") as Record<string, string>; } catch { return {}; } };
export const roomDoc = (kind: string, room: string) => rooms()[`${kind}:${room}`] ?? null;
export function rememberRoom(kind: string, room: string, docId: string | null) {
  const r = rooms();
  if (docId) r[`${kind}:${room}`] = docId; else delete r[`${kind}:${room}`];
  localStorage.setItem(ROOMS_KEY, JSON.stringify(r));
}

const BC = "bc";
const STORE = "store";

export function openSession(room: string, server = ""): CollabSession {
  const ydoc = new Y.Doc();
  const awareness = new Awareness(ydoc);
  const name = suiteAuthor();
  awareness.setLocalStateField("user", { name, color: userColor(name) });
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((f) => f());
  let synced = false;
  let serverState: CollabStatus["server"] = server ? "connecting" : "local";
  let destroyed = false;
  let fresh = true;

  // ---- Pestañas de este navegador ----
  const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(`atelier-yjs:${room}`) : null;
  type Msg = { t: "hello" | "sv"; sv: Uint8Array } | { t: "u"; u: Uint8Array } | { t: "a"; u: Uint8Array };
  const post = (m: Msg) => { if (!destroyed) channel?.postMessage(m); };
  channel?.addEventListener("message", (ev: MessageEvent<Msg>) => {
    const m = ev.data;
    if (m.t === "u") Y.applyUpdate(ydoc, m.u, BC);
    else if (m.t === "a") applyAwarenessUpdate(awareness, m.u, BC);
    else {
      // Otra pestaña pide lo que le falta; si acaba de llegar («hello»), también le pedimos lo nuestro.
      post({ t: "u", u: Y.encodeStateAsUpdate(ydoc, m.sv) });
      post({ t: "a", u: encodeAwarenessUpdate(awareness, [ydoc.clientID]) });
      if (m.t === "hello") post({ t: "sv", sv: Y.encodeStateVector(ydoc) });
    }
  });
  const onUpdate = (u: Uint8Array, origin: unknown) => {
    if (origin !== BC && origin !== STORE) post({ t: "u", u });
    schedule();
  };
  ydoc.on("update", onUpdate);
  const onAwareness = ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
    const changed = [...added, ...updated, ...removed];
    if (origin !== BC && changed.includes(ydoc.clientID)) post({ t: "a", u: encodeAwarenessUpdate(awareness, changed) });
    notify();
  };
  awareness.on("update", onAwareness);
  // Las pestañas cerradas sin despedirse desaparecen al caducar su estado (30 s).
  const ping = window.setInterval(() => { if (awareness.getLocalState()) awareness.setLocalState({ ...awareness.getLocalState() }); }, 15000);
  // Al cerrar la pestaña, los demás dejan de verla en el momento.
  const bye = () => removeAwarenessStates(awareness, [ydoc.clientID], "pagehide");
  window.addEventListener("pagehide", bye);

  // ---- Guardado local del Y.Doc ----
  let saveTimer: number | undefined;
  const save = () => { saveTimer = undefined; void idbSet(storeKey(room), Y.encodeStateAsUpdate(ydoc)).catch(() => undefined); };
  function schedule() { if (!destroyed && saveTimer === undefined) saveTimer = window.setTimeout(save, 400); }

  // ---- Servidor (opcional) ----
  let ws: { destroy(): void; on(ev: string, f: (x: never) => void): void } | null = null;

  const ready = (async () => {
    const stored = (await idbGet(storeKey(room)).catch(() => undefined)) as Uint8Array | undefined;
    if (stored && stored.byteLength > 2) { Y.applyUpdate(ydoc, stored, STORE); fresh = false; }
    if (destroyed) return;
    post({ t: "hello", sv: Y.encodeStateVector(ydoc) });
    const waits: Promise<unknown>[] = [new Promise((r) => setTimeout(r, 600))];
    if (server) {
      const { WebsocketProvider } = await import("y-websocket");
      if (destroyed) return;
      const p = new WebsocketProvider(server, room, ydoc, { awareness });
      ws = p as unknown as typeof ws;
      p.on("status", ({ status }: { status: string }) => { serverState = status === "connected" ? "connected" : status === "connecting" ? "connecting" : "disconnected"; notify(); });
      waits.push(new Promise<void>((r) => { const t = setTimeout(r, 4000); p.on("sync", (s: boolean) => { if (s) { clearTimeout(t); r(); } }); }));
    }
    await Promise.all(waits);
  })().finally(() => { synced = true; notify(); });

  let cached: CollabStatus | null = null;
  listeners.add(() => { cached = null; });
  return {
    room, server, ydoc, awareness, provider: { awareness },
    get fresh() { return fresh; },
    ready,
    status() {
      if (cached) return cached;
      const users: CollabUser[] = [];
      awareness.getStates().forEach((s, id) => {
        const u = (s as { user?: { name?: string; color?: string } }).user;
        if (u?.name) users.push({ name: u.name, color: u.color ?? "#888", clientId: id, self: id === ydoc.clientID });
      });
      users.sort((a, b) => Number(b.self) - Number(a.self) || a.name.localeCompare(b.name));
      return (cached = { synced, server: serverState, users });
    },
    subscribe(f) { listeners.add(f); return () => listeners.delete(f); },
    destroy() {
      if (destroyed) return;
      removeAwarenessStates(awareness, [ydoc.clientID], "destroy");
      destroyed = true;
      window.clearInterval(ping);
      window.removeEventListener("pagehide", bye);
      if (saveTimer !== undefined) { window.clearTimeout(saveTimer); save(); }
      ws?.destroy();
      channel?.close();
      ydoc.off("update", onUpdate);
      awareness.off("update", onAwareness);
      awareness.destroy();
      ydoc.destroy();
    },
  };
}
