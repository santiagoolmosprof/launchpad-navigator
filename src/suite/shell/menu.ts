/**
 * Modelo de menús común a todas las apps de la suite. Cada app describe sus menús (Archivo,
 * Edición, Ver…) con estos tipos y la cabecera común los dibuja igual en todas.
 */
export type MenuEntry = { label: string; sc?: string; run?: () => void; disabled?: boolean; why?: string; checked?: boolean };
export type MenuSub = { sub: string; items: MenuItem[] };
export type MenuItem = MenuEntry | MenuSub | "-";
export type MenuDef = { title: string; items: MenuItem[] };

export const isSub = (i: MenuItem): i is MenuSub => typeof i === "object" && "sub" in i;

export const mod = typeof navigator !== "undefined" && /Mac|iPad|iPhone/.test(navigator.platform) ? "⌘" : "Ctrl+";
