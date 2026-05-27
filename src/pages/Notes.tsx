import { useStore } from "@/lib/store";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Plus, Trash2 } from "lucide-react";

export default function Notes() {
  const { notes, updateNote, addNote, deleteNote } = useStore();
  const [newTitle, setNewTitle] = useState("");

  return (
    <div className="p-6 lg:p-10 max-w-4xl mx-auto space-y-6 animate-fade-in">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Notes & Strategy</h1>
        <p className="text-muted-foreground mt-1">Capture thinking that powers decisions.</p>
      </div>

      <div className="space-y-4">
        {notes.map((n) => (
          <div key={n.id} className="rounded-2xl border border-border/60 bg-card p-5 shadow-soft">
            <div className="flex items-center gap-2 mb-3">
              <Input
                value={n.title}
                onChange={(e) => updateNote(n.id, { title: e.target.value })}
                className="text-lg font-semibold border-0 px-0 shadow-none focus-visible:ring-0"
              />
              <Button size="icon" variant="ghost" className="text-muted-foreground hover:text-destructive" onClick={() => deleteNote(n.id)}>
                <Trash2 className="size-4" />
              </Button>
            </div>
            <Textarea
              value={n.body}
              onChange={(e) => updateNote(n.id, { body: e.target.value })}
              className="min-h-[140px] resize-y leading-relaxed"
              placeholder="Start writing…"
            />
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-dashed border-border-strong bg-card/50 p-4 flex gap-2">
        <Input
          placeholder="New note title…"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && newTitle.trim()) {
              addNote(newTitle.trim());
              setNewTitle("");
            }
          }}
        />
        <Button onClick={() => { if (newTitle.trim()) { addNote(newTitle.trim()); setNewTitle(""); } }}>
          <Plus className="size-4 mr-1" /> Add note
        </Button>
      </div>
    </div>
  );
}
