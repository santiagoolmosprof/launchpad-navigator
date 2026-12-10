import { useState } from "react";
import { Copy, Users } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { setSuiteAuthor, suiteAuthor } from "../review/comments";
import { defaultServer, inviteLink, setDefaultServer, type CollabSession } from "./session";
import { useCollabStatus } from "./useCollab";

import { tt } from "@/suite/i18n";
export interface Shared { room: string; server?: string; host?: boolean }

/** Compartir un documento para editarlo a la vez (Folio y Guion). */
export function CollabDialog({ kind, shared, session, onShare, onStop, onClose }: {
  kind: "folio" | "guion" | "hojas" | "diapositivas";
  shared: Shared | undefined;
  session: CollabSession | null;
  onShare: (server: string) => void;
  onStop: () => void;
  onClose: () => void;
}) {
  const status = useCollabStatus(session);
  const [server, setServer] = useState(shared?.server ?? defaultServer());
  const [name, setName] = useState(suiteAuthor());
  const link = shared ? inviteLink(kind, shared.room, shared.server ?? "") : "";
  const validServer = !server || /^wss?:\/\/\S+$/.test(server.trim());
  const saveName = () => { if (name.trim() && name.trim() !== suiteAuthor()) { setSuiteAuthor(name.trim()); toast.success(tt("Nombre actualizado. Se verá al volver a abrir el documento.")); } };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="st-dialog max-w-lg">
        <DialogTitle>{tt("Colaborar")}</DialogTitle>
        <DialogDescription>
          {tt("Editad el documento a la vez: cada persona ve los cambios y el cursor de las demás al momento. Cada participante conserva una copia en su navegador.")}
        </DialogDescription>
        <label className="st-field">{tt("Tu nombre")}
          <input className="st-input" value={name} onChange={(e) => setName(e.target.value)} onBlur={saveName} />
        </label>
        {!shared ? (
          <>
            <label className="st-field">{tt("Servidor de colaboración (opcional)")}
              <input className="st-input" placeholder="wss://colabora.ejemplo.com" value={server} onChange={(e) => setServer(e.target.value)} aria-invalid={!validServer} />
            </label>
            <p className="st-muted text-xs">
              {tt("Sin servidor, el documento se comparte entre las pestañas y ventanas de este navegador. Para trabajar con otras personas indica un servidor compatible con y-websocket (el proyecto incluye uno:")} <code>{tt("npm run collab-server")}</code>).
            </p>
            <div className="st-dialog-actions">
              <button type="button" className="st-action" onClick={onClose}>{tt("Cancelar")}</button>
              <button type="button" className="st-action is-primary" disabled={!validServer} onClick={() => { setDefaultServer(server); onShare(server.trim()); }}><Users /> {tt("Compartir")}</button>
            </div>
          </>
        ) : (
          <>
            <div className="st-collab-link">
              <input className="st-input" readOnly value={link} aria-label={tt("Enlace para invitar")} onFocus={(e) => e.currentTarget.select()} />
              <button type="button" className="st-action" onClick={() => void navigator.clipboard.writeText(link).then(() => toast.success(tt("Enlace copiado")), () => toast.error(tt("No se pudo copiar")))}><Copy /> {tt("Copiar")}</button>
            </div>
            <p className="st-muted text-xs">
              {shared.server
                ? status.server === "connected" ? tt("Conectado a {0}.", shared.server) : status.server === "connecting" ? tt("Conectando con {0}…", shared.server) : tt("Sin conexión con {0}; los cambios se envían al reconectar.", shared.server)
                : tt("Sin servidor: solo se comparte entre pestañas y ventanas de este navegador.")}
            </p>
            <div className="st-section-title mt-2">{tt("Conectados (")}{status.users.length})</div>
            <ul className="st-collab-users">
              {status.users.map((u) => <li key={u.clientId}><span className="st-collab-dot" style={{ background: u.color }} />{u.name}{u.self ? tt(" (tú)") : ""}</li>)}
            </ul>
            <div className="st-dialog-actions">
              <button type="button" className="st-action" onClick={onStop} title={tt("Este documento deja de sincronizarse; tu copia se queda como está")}>{tt("Dejar de compartir")}</button>
              <button type="button" className="st-action is-primary" onClick={onClose}>{tt("Listo")}</button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Indicador para la barra superior: personas conectadas con su color. */
export function CollabBadge({ session, onClick }: { session: CollabSession | null; onClick: () => void }) {
  const status = useCollabStatus(session);
  if (!session) return null;
  const others = status.users.filter((u) => !u.self);
  const offline = status.server === "disconnected";
  return (
    <button type="button" className={`st-collab-badge${offline ? " is-offline" : ""}`} onClick={onClick} title={offline ? tt("Sin conexión con el servidor") : others.length ? tt("Con {0}", others.map((u) => u.name).join(", ")) : tt("Compartido · nadie más conectado")}>
      <Users />
      {others.slice(0, 4).map((u) => <span key={u.clientId} className="st-collab-avatar" style={{ background: u.color }}>{u.name.slice(0, 1).toUpperCase()}</span>)}
      {!others.length && <span>{tt("Compartido")}</span>}
    </button>
  );
}
