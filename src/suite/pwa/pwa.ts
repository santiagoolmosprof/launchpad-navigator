import { useSyncExternalStore } from "react";

/**
 * Estado de la app instalable: si hay conexión, si el contenido ya está guardado para
 * usarse sin red y si hay una versión nueva esperando. El service worker solo se registra
 * en producción (en desarrollo no existe y todo esto queda en reposo).
 */
type PwaState = { online: boolean; offlineReady: boolean; needRefresh: boolean; canInstall: boolean };

let state: PwaState = { online: typeof navigator === "undefined" ? true : navigator.onLine, offlineReady: false, needRefresh: false, canInstall: false };
const listeners = new Set<() => void>();
const set = (p: Partial<PwaState>) => { state = { ...state, ...p }; listeners.forEach((l) => l()); };
let update: ((reload?: boolean) => Promise<void>) | null = null;
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let installEvent: InstallEvent | null = null;

export async function promptInstall() {
  if (!installEvent) return;
  await installEvent.prompt();
  const { outcome } = await installEvent.userChoice;
  if (outcome === "accepted") { installEvent = null; set({ canInstall: false }); }
}

export function initPwa() {
  if (typeof window === "undefined") return;
  window.addEventListener("online", () => set({ online: true }));
  window.addEventListener("offline", () => set({ online: false }));
  // Chrome, Edge y Android ofrecen instalar con un botón propio; Safari lo hace desde Compartir.
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvent = e as InstallEvent; set({ canInstall: true }); });
  window.addEventListener("appinstalled", () => { installEvent = null; set({ canInstall: false }); });
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  void import("virtual:pwa-register").then(({ registerSW }) => {
    update = registerSW({
      immediate: true,
      onNeedRefresh: () => set({ needRefresh: true }),
      onOfflineReady: () => set({ offlineReady: true }),
      onRegisteredSW: (_url, reg) => {
        // Buscar versiones nuevas cada hora mientras la app siga abierta.
        if (reg) setInterval(() => { if (navigator.onLine) void reg.update(); }, 60 * 60 * 1000);
      },
    });
  }).catch(() => { /* sin service worker */ });
}

export const applyUpdate = () => void update?.(true);
export const dismissPwa = () => set({ offlineReady: false, needRefresh: false });

export function usePwa() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state, () => state);
}

/** Pantallas táctiles y estrechas: se usa para adaptar menús y barras. */
export const isTouch = () => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
