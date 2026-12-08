import { describe, expect, it } from "vitest";
import { exportOdtBytes, htmlToMarkdown, importOdt, markdownToHtml } from "@/apps/folio/lib/formats";

const html = `<p data-style="title">Memoria</p><h1>Introducción</h1><p>Texto con <strong>negrita</strong>, <em>cursiva</em> y un <a href="https://ejemplo.com">enlace</a>.<sup data-footnote="Fuente propia"></sup></p>`
  + `<ul><li><p>Uno</p></li><li><p>Dos</p></li></ul><ol><li><p>Primero</p></li></ol><blockquote><p>Cita</p></blockquote>`
  + `<div data-page-break=""></div><table><tbody><tr><th><p>A</p></th><th><p>B</p></th></tr><tr><td><p>1</p></td><td><p>2</p></td></tr></tbody></table><div data-toc=""></div>`;

describe("Folio: Markdown", () => {
  it("exporta los elementos principales", () => {
    const md = htmlToMarkdown(html);
    expect(md).toContain("# Memoria");
    expect(md).toContain("## Introducción");
    expect(md).toContain("**negrita**");
    expect(md).toContain("*cursiva*");
    expect(md).toContain("[enlace](https://ejemplo.com)");
    expect(md).toContain("[^1]");
    expect(md).toContain("[^1]: Fuente propia");
    expect(md).toContain("- Uno");
    expect(md).toContain("1. Primero");
    expect(md).toContain("> Cita");
    expect(md).toContain("| A | B |");
    expect(md).toContain("<!-- salto de página -->");
    expect(md).toContain("[TOC]");
  });

  it("ida y vuelta conserva estructura, notas y saltos", () => {
    const back = markdownToHtml(htmlToMarkdown(html));
    expect(back).toContain('data-style="title"');
    expect(back).toContain("<h1>Introducción</h1>");
    expect(back).toContain('data-footnote="Fuente propia"');
    expect(back).toContain("data-page-break");
    expect(back).toContain("data-toc");
    expect(back).toContain("<table>");
    expect(back).toContain("<strong>negrita</strong>");
  });

  it("escapa caracteres especiales del texto", () => {
    expect(htmlToMarkdown("<p>2 * 3 = 6</p><p># no es título</p><p>1. tampoco lista</p>")).toMatch(/2 \\\* 3 = 6[\s\S]*\\# no es título[\s\S]*1\\. tampoco/);
  });
});

describe("Folio: OpenDocument", () => {
  it("ida y vuelta conserva títulos, marcas, listas, tablas, notas y saltos", async () => {
    const doc = { id: "x", title: "Memoria", content: html, createdAt: "", updatedAt: "", pageSettings: { size: "a4" as const, orientation: "portrait" as const, margins: "normal" as const, footer: "{página}" } };
    const r = await importOdt(await exportOdtBytes(doc));
    expect(r.title).toBe("Memoria");
    expect(r.html).toContain('data-style="title"');
    expect(r.html).toContain("<h1>Introducción</h1>");
    expect(r.html).toMatch(/<strong>negrita<\/strong>/);
    expect(r.html).toMatch(/<em>cursiva<\/em>/);
    expect(r.html).toContain('data-footnote="Fuente propia"');
    expect(r.html).toContain("<ul>");
    expect(r.html).toContain("<ol>");
    expect(r.html).toContain("<blockquote>");
    expect(r.html).toContain("data-page-break");
    expect(r.html).toContain("<table>");
    expect(r.html).toContain("data-toc");
  });
});
