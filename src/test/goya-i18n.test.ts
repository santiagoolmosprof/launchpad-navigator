import { describe, expect, it } from "vitest";
import { translateText } from "@/apps/foto/translate";
import { ES, ES_NAMES } from "@/apps/foto/es";
import { nm, setNamer } from "@/apps/foto/engine/names";

describe("Goya en español", () => {
  it("traduce textos exactos conservando los espacios", () => {
    expect(translateText(" Layers ")).toBe(" Capas ");
    expect(translateText("Save as GOYA file…")).toBe("Guardar como archivo GOYA…");
  });
  it("traduce etiquetas con partes variables", () => {
    expect(translateText("Brush (B)")).toBe("Pincel (B)");
    expect(translateText("Close Estudio alpino")).toBe("Cerrar Estudio alpino");
    expect(translateText("Favourite Soft Round")).toBe("Favorito: Redondo suave");
  });
  it("no toca mensajes sin traducción que empiezan como un patrón", () => {
    expect(translateText("Select a region first")).toBeNull();
    expect(translateText("Mi cuadro")).toBeNull();
  });
  it("las traducciones no están vacías", () => {
    for (const [k, v] of Object.entries(ES)) expect(v.trim(), k).not.toBe("");
  });
  it("el motor nombra capas en el idioma instalado y vuelve al inglés", () => {
    setNamer((t) => ES_NAMES[t] ?? t);
    expect(nm("Layer {0}").replace("{0}", "3")).toBe("Capa 3");
    setNamer(undefined);
    expect(nm("Layer {0}")).toBe("Layer {0}");
  });
});
