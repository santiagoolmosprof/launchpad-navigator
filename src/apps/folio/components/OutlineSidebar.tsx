import { Button } from "@/components/ui/button";
import type { Editor } from "@tiptap/react";

import { tt } from "@/suite/i18n";
export interface HeadingItem {
  level: number;
  text: string;
  pos: number;
}

export function extractHeadings(editor: Editor | null): HeadingItem[] {
  if (!editor) return [];
  const items: HeadingItem[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "heading") {
      const text = node.textContent.trim();
      if (text) {
        items.push({ level: Number(node.attrs["level"] ?? 1), text, pos });
      }
    }
  });
  return items;
}

interface OutlineSidebarProps {
  headings: HeadingItem[];
  onSelectHeading: (pos: number) => void;
}

export function OutlineSidebar({ headings, onSelectHeading }: OutlineSidebarProps) {
  return (
    <aside className="no-print hidden w-60 shrink-0 flex-col border-r border-border bg-card md:flex">
      <div className="border-b border-border px-3 py-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {tt("Índice de títulos")}
        </h2>
      </div>
      <nav className="flex-1 overflow-y-auto p-2" aria-label={tt("Índice del documento")}>
        {headings.length === 0 ? (
          <p className="px-2 py-3 text-xs text-muted-foreground">
            {tt("Añade títulos (Título 1, 2 o 3) para generar el índice navegable.")}
          </p>
        ) : (
          <ul className="space-y-0.5">
            {headings.map((item, idx) => (
              <li key={`${item.pos}-${idx}`}>
                <Button variant="ghost"
                  type="button"
                  onClick={() => onSelectHeading(item.pos)}
                  className={`w-full truncate rounded px-2 py-1 text-left text-xs transition-colors hover:bg-secondary hover:text-foreground ${
                    item.level === 1
                      ? "font-semibold text-foreground"
                      : item.level === 2
                        ? "pl-4 text-foreground/85"
                        : "pl-6 text-muted-foreground"
                  }`}
                  title={item.text}
                >
                  {item.text}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </nav>
    </aside>
  );
}