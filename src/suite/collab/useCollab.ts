import { useEffect, useState, useSyncExternalStore } from "react";
import { openSession, type CollabSession, type CollabStatus } from "./session";

/** Abre la sesión de la sala mientras el documento compartido esté abierto. */
export function useCollabSession(room: string | undefined, server = ""): CollabSession | null {
  const [session, setSession] = useState<CollabSession | null>(null);
  useEffect(() => {
    if (!room) { setSession(null); return; }
    const s = openSession(room, server);
    setSession(s);
    // El editor ligado a esta sesión se destruye en el mismo ciclo: se cierra justo después.
    return () => { setSession(null); window.setTimeout(() => s.destroy(), 0); };
  }, [room, server]);
  return session;
}

const IDLE: CollabStatus = { synced: false, server: "local", users: [] };
export function useCollabStatus(session: CollabSession | null): CollabStatus {
  return useSyncExternalStore(
    (f) => (session ? session.subscribe(f) : () => {}),
    () => (session ? session.status() : IDLE),
  );
}
