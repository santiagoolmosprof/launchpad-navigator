import { CloudOff, Download, X } from "lucide-react";
import { applyUpdate, dismissPwa, usePwa } from "./pwa";
import { tt } from "@/suite/i18n";

/** Avisos discretos de la app instalable: sin conexión, lista sin red y versión nueva. */
export function PwaStatus() {
  const { online, offlineReady, needRefresh } = usePwa();
  return (
    <div className="pwa-status" role="status" aria-live="polite">
      {!online && (
        <div className="pwa-chip" title={tt("Los cambios se guardan en este dispositivo. La colaboración en tiempo real se reanudará al volver la conexión.")}>
          <CloudOff className="size-3.5" aria-hidden /> {tt("Sin conexión")}
        </div>
      )}
      {(needRefresh || offlineReady) && (
        <div className="pwa-toast">
          {needRefresh ? (
            <>
              <Download className="size-4 shrink-0" aria-hidden />
              <span>{tt("Hay una versión nueva de Atelier.")}</span>
              <button type="button" className="pwa-btn" onClick={applyUpdate}>{tt("Actualizar")}</button>
            </>
          ) : (
            <span>{tt("Atelier está lista para usarse sin conexión.")}</span>
          )}
          <button type="button" className="pwa-x" aria-label={tt("Cerrar")} onClick={dismissPwa}><X className="size-3.5" /></button>
        </div>
      )}
    </div>
  );
}
