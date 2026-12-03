import { create } from "zustand";

/**
 * Teclas modificadoras en pantalla para tabletas (Shift y Alt "pegajosos", como la rueda de
 * modificadores de Linearity Curve). El lienzo las combina con las del teclado mediante SH() y AL().
 */
export const useMods = create<{ shift: boolean; alt: boolean; set: (p: Partial<{ shift: boolean; alt: boolean }>) => void }>((set) => ({
  shift: false,
  alt: false,
  set: (p) => set(p),
}));

export const SH = (e: { shiftKey: boolean }) => e.shiftKey || useMods.getState().shift;
export const AL = (e: { altKey: boolean }) => e.altKey || useMods.getState().alt;
