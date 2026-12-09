import { useSyncExternalStore } from "react";

/**
 * Pantallas estrechas (teléfono, tableta en vertical con paneles): los paneles laterales pasan a
 * superponerse al documento y empiezan cerrados, las barras se desplazan en horizontal y Guion
 * ajusta el zoom de la página al ancho. El punto de corte coincide con el de shell.css.
 */
export const COMPACT_QUERY = "(max-width: 820px)";
export const PHONE_QUERY = "(max-width: 600px)";

const mq = (q: string) => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(q) : null);
export const isCompact = () => !!mq(COMPACT_QUERY)?.matches;
export const isPhone = () => !!mq(PHONE_QUERY)?.matches;

function useMedia(q: string) {
  return useSyncExternalStore(
    (l) => { const m = mq(q); m?.addEventListener("change", l); window.addEventListener("resize", l); return () => { m?.removeEventListener("change", l); window.removeEventListener("resize", l); }; },
    () => !!mq(q)?.matches,
    () => false,
  );
}
export const useCompact = () => useMedia(COMPACT_QUERY);

/** Ancho útil de la ventana (se actualiza al girar o redimensionar). */
export function useViewportWidth() {
  return useSyncExternalStore(
    (l) => { window.addEventListener("resize", l); return () => window.removeEventListener("resize", l); },
    () => window.innerWidth,
    () => 1280,
  );
}
