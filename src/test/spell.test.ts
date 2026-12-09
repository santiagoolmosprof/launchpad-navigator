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

import { readFileSync } from "fs";
import nspell from "nspell";
import { encliticOk } from "@/suite/spell/rules";

describe("Corrector: pronombres pegados", () => {
  const sp = nspell(readFileSync("node_modules/dictionary-es/index.aff", "utf8"), readFileSync("node_modules/dictionary-es/index.dic", "utf8"));
  const ok = (w: string) => sp.correct(w) || encliticOk(w, (x) => sp.correct(x));
  it("acepta infinitivos, gerundios e imperativos con enclíticos", () => {
    for (const w of ["apagarlo", "decírselo", "dándole", "apágalo", "dime", "hazlo", "comprándolas", "llevarnos"]) expect(ok(w), w).toBe(true);
  });
  it("no da por buenas palabras inventadas", () => {
    for (const w of ["apagarlox", "xyzlo", "cassala", "perroslo"]) expect(ok(w), w).toBe(false);
  });
});
