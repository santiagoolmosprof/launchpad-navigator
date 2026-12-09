import { afterEach, describe, expect, it } from "vitest";
import { setLocaleForTests, tt, ttc } from "@/suite/i18n";
import { EN } from "@/suite/i18n/en";

const marks = (s: string) => (s.match(/\{\d+\}|\{[a-záéíóúñ]+\}/gi) ?? []).sort().join(",");

describe("interfaz en inglés", () => {
  afterEach(() => setLocaleForTests("es", null));

  it("en español devuelve el texto original y sustituye los valores", () => {
    expect(tt("Guardar")).toBe("Guardar");
    expect(tt("Abierto «{0}».", "Carta")).toBe("Abierto «Carta».");
  });

  it("en inglés traduce, sustituye y cae al original si falta la entrada", () => {
    setLocaleForTests("en", EN);
    expect(tt("Guardar")).toBe("Save");
    expect(tt("Abierto «{0}».", "Carta")).toBe("Opened “Carta”.");
    expect(tt("Texto que no existe")).toBe("Texto que no existe");
    expect(ttc("portada", "Inicio")).toBe("Home");
    expect(tt("Inicio")).toBe("Start");
  });

  it("cada traducción conserva los marcadores del original", () => {
    const bad = Object.entries(EN).filter(([k, v]) => marks(k.replace(/^[^|]+\|/, "")) !== marks(v)).map(([k]) => k);
    expect(bad).toEqual([]);
  });
});
