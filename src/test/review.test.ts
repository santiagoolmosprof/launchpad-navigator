import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { cleanComments, Comments, commentsKey, findQuote, mergeAnchors, type Anchor, type DocComment } from "@/suite/review/comments";
import { autoVersion, type VersionMeta } from "@/suite/review/versions";
import { diffText } from "@/suite/review/diff";

const editors: Editor[] = [];
afterEach(() => { editors.splice(0).forEach((e) => e.destroy()); vi.useRealTimers(); });

function setup(html: string) {
  const seen: Record<string, Anchor>[] = [];
  const editor = new Editor({ extensions: [StarterKit, Comments.configure({ onAnchors: (a) => seen.push(a), onActivate: () => {} })], content: html });
  editors.push(editor);
  return { editor, seen };
}
const comment = (editor: Editor, quote: string, id = "c1"): DocComment => {
  const r = findQuote(editor.state.doc, quote, 0)!;
  return { id, author: "Ana", date: "2026-12-08T10:00:00Z", text: "nota", quote, from: r.from, to: r.to, replies: [] };
};
const anchor = (editor: Editor, id = "c1") => commentsKey.getState(editor.state)!.anchors.get(id)!;

describe("Comentarios anclados", () => {
  it("el ancla sigue al texto al escribir antes y dentro", () => {
    const { editor } = setup("<p>Hola mundo cruel</p>");
    editor.commands.setComments([comment(editor, "mundo")]);
    editor.commands.insertContentAt(1, "Ay, ");
    let a = anchor(editor);
    expect(editor.state.doc.textBetween(a.from, a.to)).toBe("mundo");
    editor.commands.insertContentAt(a.from + 2, "XX");
    a = anchor(editor);
    expect(a.quote).toBe("muXXndo");
  });

  it("se recoloca por la cita cuando el contenido se sustituye entero", () => {
    const { editor } = setup("<p>Uno</p><p>Dos tres</p>");
    editor.commands.setComments([comment(editor, "tres")]);
    editor.commands.setContent("<p>Nuevo párrafo</p><p>Uno</p><p>Dos tres</p>");
    const a = anchor(editor);
    expect(a.orphan).toBeFalsy();
    expect(editor.state.doc.textBetween(a.from, a.to)).toBe("tres");
  });

  it("queda huérfano si se borra el texto comentado", () => {
    const { editor } = setup("<p>Borra esto ya</p>");
    editor.commands.setComments([comment(editor, "esto")]);
    const a = anchor(editor);
    editor.commands.deleteRange({ from: a.from, to: a.to });
    expect(anchor(editor).orphan).toBe(true);
  });

  it("dibuja una decoración por comentario abierto y ninguna para los resueltos", () => {
    const { editor } = setup("<p>uno dos tres</p>");
    editor.commands.setComments([comment(editor, "uno", "a"), { ...comment(editor, "tres", "b"), resolved: true }]);
    expect(editor.view.dom.querySelectorAll(".st-comment")).toHaveLength(1);
  });

  it("avisa de las anclas movidas y mergeAnchors solo cambia lo necesario", async () => {
    vi.useFakeTimers();
    const { editor, seen } = setup("<p>texto comentado</p>");
    const list = [comment(editor, "comentado")];
    editor.commands.setComments(list);
    editor.commands.insertContentAt(1, ">> ");
    vi.advanceTimersByTime(300);
    expect(seen).toHaveLength(1);
    const merged = mergeAnchors(list, seen[0]!);
    expect(merged[0]!.from).toBe(list[0]!.from + 3);
    expect(mergeAnchors(merged, seen[0]!)).toBe(merged);
  });

  it("cleanComments descarta basura y recorta", () => {
    const out = cleanComments([{ id: "x", text: "a".repeat(5000), from: -3, to: "no", replies: [{ text: "r" }] }, null, 5, { nope: 1 }]);
    expect(out).toHaveLength(1);
    expect(out[0]!.text).toHaveLength(4000);
    expect(out[0]!.from).toBe(0);
    expect(out[0]!.replies[0]!.text).toBe("r");
  });
});

describe("Historial de versiones", () => {
  type V = VersionMeta & { text: string };
  const v = (id: string, minutesAgo: number, text: string, auto = false): V => ({ id, name: id, date: new Date(Date.now() - minutesAgo * 60_000).toISOString(), text, ...(auto ? { auto } : {}) });
  const make = (text: string) => () => ({ id: "new", name: "Al abrir", date: new Date().toISOString(), auto: true, text });

  it("no crea versión automática si la última es reciente o idéntica", () => {
    expect(autoVersion([v("a", 5, "x")], make("y"), (x) => x.text, "y")).toBeNull();
    expect(autoVersion([v("a", 120, "x")], make("x"), (x) => x.text, "x")).toBeNull();
    expect(autoVersion([], make(""), (x) => x.text, "  ")).toBeNull();
  });

  it("crea una y conserva solo las últimas automáticas", () => {
    const list = Array.from({ length: 10 }, (_, i) => v(`auto${i}`, 500 - i, `t${i}`, true));
    const next = autoVersion([v("manual", 900, "m"), ...list], make("nuevo"), (x) => x.text, "nuevo")!;
    expect(next.filter((x) => x.auto)).toHaveLength(10);
    expect(next[0]!.id).toBe("manual");
    expect(next.some((x) => x.id === "auto0")).toBe(false);
    expect(next[next.length - 1]!.id).toBe("new");
  });

  it("diffText marca líneas añadidas y quitadas", () => {
    const d = diffText("a\nb\nc", "a\nB\nc\nd");
    expect(d.filter((x) => x.type === "removed").map((x) => x.text)).toEqual(["b"]);
    expect(d.filter((x) => x.type === "added").map((x) => x.text)).toEqual(["B", "d"]);
  });
});
