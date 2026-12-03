import type { SymbolDef } from "./types";

/**
 * Registro de las definiciones de símbolos del documento actual, para que el cálculo de límites y
 * el dibujo de las instancias no necesiten recibir el documento. La tienda lo mantiene al día.
 */
const defs = new Map<string, SymbolDef>();
let last: SymbolDef[] | undefined;

export function syncSymbols(list: SymbolDef[] | undefined) {
  if (list === last) return;
  last = list;
  defs.clear();
  list?.forEach((d) => defs.set(d.id, d));
}

export const getSymbol = (id: string) => defs.get(id);
