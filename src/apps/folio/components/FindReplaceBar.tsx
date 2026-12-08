import { Button } from "@/components/ui/button";
import { useEffect, useMemo, useState } from "react";
import { searchDocument } from "../lib/search-document";
import type { Editor } from "@tiptap/react";
import { ChevronDown, ChevronUp, Replace, X } from "lucide-react";

interface FindReplaceBarProps {
  editor: Editor | null;
  onClose: () => void;
}

interface MatchRange {
  from: number;
  to: number;
}

function findMatches(editor: Editor, query: string): MatchRange[] {
  return searchDocument(editor.state.doc, query);
}

export function FindReplaceBar({ editor, onClose }: FindReplaceBarProps) {
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!editor) return;
    const refresh = () => setTick(t => t + 1);
    editor.on("update", refresh);
    return () => {editor.off("update", refresh);};
  }, [editor]);

  const matches = useMemo(() => {
    void tick;
    if (!editor || !query) return [];
    return findMatches(editor, query);
  }, [editor, query, tick]);

  const focusMatch = (index: number, list: MatchRange[]) => {
    if (!editor || list.length === 0) return;
    const safeIdx = ((index % list.length) + list.length) % list.length;
    const target = list[safeIdx];
    if (!target) return;
    setActiveIndex(safeIdx);
    editor.chain().focus().setTextSelection({ from: target.from, to: target.to }).scrollIntoView().run();
  };

  const handleReplaceOne = () => {
    if (!editor || matches.length === 0) return;
    const safeIdx = activeIndex < matches.length ? activeIndex : 0;
    const target = matches[safeIdx];
    if (!target) return;
    editor.view.dispatch(editor.state.tr.insertText(replacement, target.from, target.to));
    setTick((t) => t + 1);
  };

  const handleReplaceAll = () => {
    if (!editor || matches.length === 0) return;
    const tr = editor.state.tr;
    for (let i = matches.length - 1; i >= 0; i--) {
      const m = matches[i];
      if (m) tr.insertText(replacement, m.from, m.to);
    }
    editor.view.dispatch(tr);
    setActiveIndex(0);
    setTick((t) => t + 1);
  };

  return (
    <div className="no-print fixed right-4 top-28 z-30 w-80 rounded-lg border border-border bg-card p-3 shadow-lg">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-semibold text-foreground">Buscar y reemplazar</span>
        <Button variant="ghost" type="button" onClick={onClose} aria-label="Cerrar buscador" className="rounded p-0.5 hover:bg-secondary">
          <X className="h-3.5 w-3.5 text-muted-foreground" />
        </Button>
      </div>

      <div className="space-y-2">
        <div className="flex items-center gap-1">
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => e.key === "Enter" && focusMatch(activeIndex + 1, matches)}
            placeholder="Buscar texto…"
            className="h-7 flex-1 rounded border border-border bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
            autoFocus
          />
          <span className="w-12 text-center font-mono text-[11px] text-muted-foreground">
            {matches.length ? `${Math.min(activeIndex + 1, matches.length)}/${matches.length}` : "0/0"}
          </span>
          <Button variant="ghost"
            type="button"
            onClick={() => focusMatch(activeIndex - 1, matches)}
            disabled={matches.length === 0}
            className="rounded p-1 hover:bg-secondary disabled:opacity-40"
            aria-label="Coincidencia anterior"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost"
            type="button"
            onClick={() => focusMatch(activeIndex + 1, matches)}
            disabled={matches.length === 0}
            className="rounded p-1 hover:bg-secondary disabled:opacity-40"
            aria-label="Siguiente coincidencia"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="flex items-center gap-1">
          <input
            type="text"
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            placeholder="Reemplazar por…"
            className="h-7 flex-1 rounded border border-border bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>

        <div className="flex items-center justify-end gap-1.5 pt-1">
          <Button variant="ghost"
            type="button"
            disabled={matches.length === 0}
            onClick={handleReplaceOne}
            className="inline-flex h-7 items-center gap-1 rounded border border-border bg-background px-2 text-xs font-medium hover:bg-secondary disabled:opacity-40"
          >
            <Replace className="h-3 w-3" />
            Reemplazar
          </Button>
          <Button variant="ghost"
            type="button"
            disabled={matches.length === 0}
            onClick={handleReplaceAll}
            className="h-7 rounded bg-primary px-2.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
          >
            Reemplazar todo
          </Button>
        </div>
      </div>
    </div>
  );
}