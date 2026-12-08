import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { cleanEmbedHtml, SuiteEmbed } from "@/apps/folio/lib/embed";
import { flattenEmbeds } from "@/suite/embeds";

const editors: Editor[] = [];
afterEach(() => { editors.splice(0).forEach((e) => e.destroy()); });
// Sin vista de nodo: en jsdom basta con el esquema y el HTML.
const Plain = SuiteEmbed.extend({ addNodeView: () => null });
const make = (content: string) => { const e = new Editor({ extensions: [StarterKit, Plain], content }); editors.push(e); return e; };

const SVG = `data:image/svg+xml;charset=utf-8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>')}`;
const ref = { kind: "vector" as const, docId: "doc_1", part: "ab_1" };
const snap = { title: "Póster", updatedAt: "2026-12-08T10:00:00.000Z", html: `<img src="${SVG}" alt="Póster" width="10" height="10">` };

describe("incrustaciones vivas", () => {
  it("guarda referencia e instantánea en el HTML y las recupera", () => {
    const e = make("<p>Hola</p>");
    e.commands.setTextSelection(2);
    e.commands.insertSuiteEmbed(ref, snap);
    const html = e.getHTML();
    expect(html).toContain('data-suite-embed="vector"');
    expect(html).toContain('data-doc="doc_1"');
    expect(html).toContain('data-part="ab_1"');
    const again = make(html);
    const node = again.state.doc.child(1);
    expect(node.type.name).toBe("suiteEmbed");
    expect(node.attrs).toMatchObject({ kind: "vector", docId: "doc_1", part: "ab_1", title: "Póster", live: true });
    expect(node.attrs.html).toContain("data:image/svg+xml");
    expect(again.getText()).toContain("[Vector: Póster]");
  });

  it("se inserta a nivel de documento aunque el cursor esté en una lista", () => {
    const e = make("<ul><li><p>uno</p></li></ul><p>fin</p>");
    e.commands.setTextSelection(4);
    e.commands.insertSuiteEmbed({ kind: "guion", docId: "g1", part: "" }, { title: "Guion", updatedAt: "", html: "<p data-script=\"action\">Acción.</p>" });
    expect(e.state.doc.child(0).type.name).toBe("bulletList");
    expect(e.state.doc.child(1).type.name).toBe("suiteEmbed");
    expect(e.state.doc.child(1).attrs.kind).toBe("guion");
  });

  it("limpia lo que no es una instantánea legítima", () => {
    const dirty = `<p data-script="action" onclick="x()">Hola</p><img src="x" onerror="alert(1)"><script>alert(2)</script><img src="https://ejemplo.com/a.png"><img src="${SVG}">`;
    const clean = cleanEmbedHtml(dirty);
    expect(clean).not.toMatch(/onclick|onerror|<script|ejemplo\.com/);
    expect(clean).toContain('data-script="action"');
    expect(clean).toContain("data:image/svg+xml");
    const e = make(`<figure data-suite-embed="guion" data-doc="g"><p>ok</p><img src="x" onerror="alert(1)"></figure>`);
    expect(e.state.doc.child(0).attrs.html).not.toContain("onerror");
  });

  it("al exportar, la incrustación se sustituye por su contenido", async () => {
    const html = `<p>a</p><figure data-suite-embed="guion" data-doc="g"><p data-script="sceneHeading">INT. CASA - DÍA</p></figure><p>b</p>`;
    expect(await flattenEmbeds(html, false)).toBe('<p>a</p><p data-script="sceneHeading">INT. CASA - DÍA</p><p>b</p>');
    expect(await flattenEmbeds("<p>sin incrustaciones</p>")).toBe("<p>sin incrustaciones</p>");
  });
});
