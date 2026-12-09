import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { clear, set } from "idb-keyval";
import { atelierFilename, isAtelierName, parseAtelier, serializeAtelier, wrapAtelier } from "@/suite/storage/atelier";
import { docStore, listEntries, putInbox, takeInbox } from "@/suite/storage/registry";
import { readClip, writeClip } from "@/suite/clipboard";
import { htmlToScriptBlocks, scriptBlocksToHtml, scriptBlocksToText, scriptToFolioHtml } from "@/suite/bridges/script-html";
import { guionFromAtelier, guionFromFolioHtml, guionToAtelier, guionToFolioAtelier } from "@/apps/guion/lib/atelier";
import { blankDocument, guionStore, loadLibrary, useGuion } from "@/apps/guion/lib/store";

const now = new Date().toISOString();
const meta = (id: string, title = "Doc") => ({ id, title, createdAt: now, updatedAt: now });

/** DataTransfer mínimo para jsdom. */
class FakeDT {
  data = new Map<string, string>();
  setData(t: string, v: string) { this.data.set(t, v); }
  getData(t: string) { return this.data.get(t) ?? ""; }
}

describe("Formato .gremio", () => {
  it("ida y vuelta sin pérdidas", () => {
    const f = wrapAtelier("folio", { ...meta("f1", "Informe"), preview: "x" }, { content: "<p>Hola</p>" });
    const back = parseAtelier(serializeAtelier(f));
    expect(back).toEqual(f);
  });

  it("abre también los .atelier del nombre anterior y guarda como .gremio", () => {
    const f = wrapAtelier("vector", meta("v1", "Póster"), { artboards: [] });
    expect(f.format).toBe("gremio");
    expect(atelierFilename("Póster")).toBe("Póster.gremio");
    const legacy = { ...f, format: "atelier", generator: "Atelier" };
    expect(parseAtelier(JSON.stringify(legacy)).kind).toBe("vector");
    expect(isAtelierName("viejo.ATELIER") && isAtelierName("nuevo.gremio") && !isAtelierName("x.json")).toBe(true);
  });

  it("rechaza archivos que no son de Gremio, de versiones futuras o de tipo desconocido", () => {
    expect(() => parseAtelier("{no json")).toThrow(/dañado/);
    expect(() => parseAtelier(JSON.stringify({ hola: 1 }))).toThrow(/no es un documento/);
    const ok = wrapAtelier("guion", meta("g"), { blocks: [] });
    expect(() => parseAtelier(JSON.stringify({ ...ok, formatVersion: 99 }))).toThrow(/más reciente/);
    expect(() => parseAtelier(JSON.stringify({ ...ok, kind: "otra" }))).toThrow(/desconocido/);
    expect(() => parseAtelier(JSON.stringify({ ...ok, payload: null }))).toThrow(/vacío/);
  });
});

describe("Registro común y bandeja", () => {
  beforeEach(async () => { await clear(); localStorage.clear(); });

  it("cada app guarda sus documentos y todos aparecen en el registro común", async () => {
    const a = docStore<{ id: string; x: number }>("folio");
    const b = docStore<{ id: string; y: number }>("guion");
    await a.put({ id: "1", x: 1 }, { title: "Uno", updatedAt: "2026-01-01T00:00:00Z" });
    await b.put({ id: "2", y: 2 }, { title: "Dos", updatedAt: "2026-02-01T00:00:00Z" });
    expect((await listEntries()).map((e) => e.title)).toEqual(["Dos", "Uno"]);
    expect((await listEntries("folio")).map((e) => e.id)).toEqual(["1"]);
    expect(await a.get("1")).toEqual({ id: "1", x: 1 });
    await a.remove("1");
    expect(await a.get("1")).toBeNull();
    expect((await listEntries()).map((e) => e.id)).toEqual(["2"]);
  });

  it("la bandeja solo entrega el archivo a la app de destino, una vez", async () => {
    await putInbox(wrapAtelier("folio", meta("x"), { content: "" }));
    expect(await takeInbox("guion")).toBeNull();
    expect((await takeInbox("folio"))?.id).toBe("x");
    expect(await takeInbox("folio")).toBeNull();
  });

  it("Guion migra los guiones de la versión anterior al almacén común", async () => {
    const old = blankDocument("Guion antiguo");
    await set("guion:index", [{ id: old.id, title: old.title, updatedAt: old.updatedAt }]);
    await set(`guion:doc:${old.id}`, old);
    await loadLibrary();
    expect(useGuion.getState().doc?.title).toBe("Guion antiguo");
    expect((await listEntries("guion")).map((e) => e.id)).toEqual([old.id]);
    expect(await guionStore.get(old.id)).not.toBeNull();
  });
});

describe("Portapapeles de la suite", () => {
  it("escribe texto, HTML y datos, y los datos se recuperan también desde el HTML", () => {
    const dt = new FakeDT();
    const payload = { kind: "guion" as const, type: "blocks", data: [{ type: "dialogue", text: "¿Señales?" }] };
    writeClip(dt as unknown as DataTransfer, { text: "¿Señales?", html: "<p>¿Señales?</p>", payload });
    expect(readClip(dt as unknown as DataTransfer)).toEqual(payload);
    // Navegadores que descartan los tipos propios entre pestañas: queda el HTML.
    dt.data.delete("application/x-atelier+json");
    expect(readClip(dt as unknown as DataTransfer)).toEqual(payload);
    expect(dt.getData("text/plain")).toBe("¿Señales?");
  });

  it("no inventa datos en un pegado normal", () => {
    const dt = new FakeDT();
    dt.setData("text/html", "<p>Hola</p>");
    expect(readClip(dt as unknown as DataTransfer)).toBeNull();
  });
});

describe("Puente Guion ↔ Folio", () => {
  const blocks = [
    { type: "sceneHeading", text: "int. faro - noche" },
    { type: "action", text: "Llueve.\nMucho." },
    { type: "character", text: "elena" },
    { type: "parenthetical", text: "(en voz baja)" },
    { type: "dialogue", text: "Ya viene." },
    { type: "note", text: "Revisar ritmo" },
    { type: "transition", text: "corte a:" },
  ];

  it("los elementos sobreviven a HTML y vuelta (las notas se omiten)", () => {
    const html = scriptBlocksToHtml(blocks, { inlineStyles: true });
    expect(html).toContain('data-script="character"');
    expect(html).toContain("font-family");
    expect(html).not.toContain("Revisar ritmo");
    const back = htmlToScriptBlocks(html)!;
    expect(back.map((b) => b.type)).toEqual(["sceneHeading", "action", "character", "parenthetical", "dialogue", "transition"]);
    expect(back[1].text).toBe("Llueve.\nMucho.");
    expect(back[0].text).toBe("INT. FARO - NOCHE");
  });

  it("el texto plano conserva la sangría aproximada", () => {
    const t = scriptBlocksToText(blocks).split("\n");
    expect(t).toContain("INT. FARO - NOCHE");
    expect(t.find((l) => l.trim() === "ELENA")!.startsWith("    ")).toBe(true);
  });

  it("escapa el HTML del texto del guion", () => {
    expect(scriptBlocksToHtml([{ type: "action", text: "<img src=x onerror=alert(1)>" }])).toContain("&lt;img");
  });

  it("Enviar a Folio y volver a Guion conserva los elementos y quita la portada", () => {
    const doc = { ...blankDocument("El faro"), author: "Ana", blocks: blocks.map((b, i) => ({ id: `b${i}`, type: b.type as never, text: b.text })) };
    const f = guionToFolioAtelier(doc);
    expect(f.kind).toBe("folio");
    const html = (f.payload as { content: string }).content;
    expect(html).toBe(scriptToFolioHtml("El faro", "Ana", doc.blocks));
    const again = guionFromFolioHtml("El faro", html);
    expect(again.blocks.map((b) => b.type)).toEqual(["sceneHeading", "action", "character", "parenthetical", "dialogue", "transition"]);
  });

  it("abrir un .atelier de guion valida tipos y descarta imágenes externas", () => {
    const doc = blankDocument("Prueba");
    const f = guionToAtelier({ ...doc, characters: { ELENA: { bio: "", notes: "", image: "https://evil.example/x.png" } } });
    const raw = JSON.parse(serializeAtelier(f));
    raw.payload.blocks.push({ id: "z", type: "<script>", text: 5 });
    const opened = guionFromAtelier(parseAtelier(JSON.stringify(raw)));
    expect(opened.characters.ELENA.image).toBeUndefined();
    expect(opened.blocks.at(-1)).toMatchObject({ type: "action", text: "" });
    expect(opened.id).toBe(doc.id);
  });
});
