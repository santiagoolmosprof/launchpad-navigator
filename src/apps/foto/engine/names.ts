/**
 * Nombres por defecto de documentos y capas. El motor no depende de ningún sistema de idioma:
 * la app que lo integra puede instalar un traductor (Gremio lo hace en español).
 */
let namer: (text: string) => string = (text) => text;
export function setNamer(fn: ((text: string) => string) | undefined) { namer = fn ?? ((text) => text); }
export const nm = (text: string) => namer(text);
