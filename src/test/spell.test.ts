import { describe, expect, it } from "vitest";
import { skipWord, words } from "@/suite/spell/spell";

describe("Corrector: troceado de palabras", () => {
  it("separa palabras con tildes, ñ, apóstrofos y guiones internos", () => {
    expect([...words("¿Qué tal, año socio-económico? D'Artagnan 3 veces")].map((w) => w.word)).toEqual(["Qué", "tal", "año", "socio-económico", "D'Artagnan", "veces"]);
  });
  it("da posiciones correctas", () => {
    const [, second] = [...words("hola  mundo")];
    expect(second).toEqual({ word: "mundo", index: 6 });
  });
  it("no revisa siglas, números ni letras sueltas", () => {
    expect(skipWord("ONU")).toBe(true);
    expect(skipWord("A4")).toBe(true);
    expect(skipWord("y")).toBe(true);
    expect(skipWord("casa")).toBe(false);
  });
});
