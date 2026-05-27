import { useStore } from "@/lib/store";
import { useState } from "react";
import { Phase, Task } from "@/lib/types";
import { StatusBadge } from "@/components/launchflow/StatusBadge";
import { TaskRow } from "@/components/launchflow/TaskRow";
import { TaskDrawer } from "@/components/launchflow/TaskDrawer";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Plus, ChevronDown, Pencil, Trash2, Check, X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { format } from "date-fns";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export default function Roadmap() {
  const { phases, phaseProgress, addTask, addPhase, updatePhase, deletePhase } = useStore();
  const [openIds, setOpenIds] = useState<Record<string, boolean>>(() => Object.fromEntries(phases.map((p, i) => [p.id, i < 3])));
  const [openTask, setOpenTask] = useState<Task | null>(null);
  const [newPhaseTitle, setNewPhaseTitle] = useState("");
  const [editingPhase, setEditingPhase] = useState<string | null>(null);

  return (
    <div className="p-6 lg:p-10 max-w-6xl mx-auto space-y-6 animate-fade-in">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Roadmap</h1>
        <p className="text-muted-foreground mt-1">Every phase from foundation to launch.</p>
      </div>

      <div className="space-y-4">
        {phases.map((phase, idx) => (
          <PhaseCard
            key={phase.id}
            phase={phase}
            index={idx}
            open={!!openIds[phase.id]}
            onToggle={() => setOpenIds((s) => ({ ...s, [phase.id]: !s[phase.id] }))}
            progress={phaseProgress(phase.id)}
            onOpenTask={setOpenTask}
            onAddTask={(t) => addTask(phase.id, t)}
            editing={editingPhase === phase.id}
            setEditing={(v) => setEditingPhase(v ? phase.id : null)}
            onUpdate={(patch) => updatePhase(phase.id, patch)}
            onDelete={() => deletePhase(phase.id)}
          />
        ))}
      </div>

      <div className="rounded-xl border border-dashed border-border-strong bg-card/50 p-4 flex gap-2">
        <Input
          placeholder="Add a new phase…"
          value={newPhaseTitle}
          onChange={(e) => setNewPhaseTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && newPhaseTitle.trim()) {
              addPhase(newPhaseTitle.trim());
              setNewPhaseTitle("");
            }
          }}
        />
        <Button
          onClick={() => {
            if (newPhaseTitle.trim()) {
              addPhase(newPhaseTitle.trim());
              setNewPhaseTitle("");
            }
          }}
        >
          <Plus className="size-4 mr-1" /> Add phase
        </Button>
      </div>

      <TaskDrawer task={openTask} open={!!openTask} onOpenChange={(o) => !o && setOpenTask(null)} />
    </div>
  );
}

function PhaseCard({
  phase, index, open, onToggle, progress, onOpenTask, onAddTask, editing, setEditing, onUpdate, onDelete,
}: {
  phase: Phase; index: number; open: boolean; onToggle: () => void; progress: number;
  onOpenTask: (t: Task) => void; onAddTask: (t: string) => void;
  editing: boolean; setEditing: (v: boolean) => void;
  onUpdate: (patch: Partial<Phase>) => void; onDelete: () => void;
}) {
  const [newTask, setNewTask] = useState("");
  const [draft, setDraft] = useState({ title: phase.title, description: phase.description, deadline: phase.deadline });

  const completedCount = phase.tasks.filter((t) => t.completed).length;
  const isDone = progress === 100;

  return (
    <motion.div layout className="rounded-2xl border border-border/60 bg-card shadow-soft overflow-hidden">
      <div className="p-5">
        <div className="flex items-start gap-4">
          <div className={`size-10 rounded-xl shrink-0 flex items-center justify-center text-sm font-semibold ${isDone ? "gradient-success text-white" : "gradient-soft text-primary"} border border-border/60`}>
            {isDone ? <Check className="size-5" strokeWidth={3} /> : String(index + 1).padStart(2, "0")}
          </div>
          <div className="flex-1 min-w-0">
            {editing ? (
              <div className="space-y-2">
                <Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className="text-lg font-semibold" />
                <Input value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="Description" />
                <div className="flex items-center gap-2">
                  <Input
                    type="date"
                    value={draft.deadline ? format(new Date(draft.deadline), "yyyy-MM-dd") : ""}
                    onChange={(e) => setDraft({ ...draft, deadline: e.target.value ? new Date(e.target.value).toISOString() : undefined })}
                    className="max-w-[200px]"
                  />
                  <Select value={phase.status} onValueChange={(v: any) => onUpdate({ status: v })}>
                    <SelectTrigger className="max-w-[180px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todo">Not started</SelectItem>
                      <SelectItem value="in_progress">In progress</SelectItem>
                      <SelectItem value="blocked">Blocked</SelectItem>
                      <SelectItem value="done">Done</SelectItem>
                    </SelectContent>
                  </Select>
                  <div className="flex-1" />
                  <Button size="sm" variant="ghost" onClick={() => setEditing(false)}><X className="size-4" /></Button>
                  <Button size="sm" onClick={() => { onUpdate(draft); setEditing(false); }}><Check className="size-4" /></Button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-lg font-semibold tracking-tight">{phase.title}</h3>
                  <StatusBadge status={phase.status} />
                  {phase.deadline && (
                    <span className="text-xs text-muted-foreground">· {format(new Date(phase.deadline), "MMM d, yyyy")}</span>
                  )}
                </div>
                {phase.description && <p className="text-sm text-muted-foreground mt-1">{phase.description}</p>}
              </>
            )}

            <div className="mt-3 flex items-center gap-3">
              <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                <motion.div className="h-full gradient-primary" initial={{ width: 0 }} animate={{ width: `${progress}%` }} transition={{ duration: 0.6 }} />
              </div>
              <span className="text-xs text-muted-foreground tabular-nums w-24 text-right">{completedCount}/{phase.tasks.length} · {progress}%</span>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {!editing && (
              <>
                <Button size="icon" variant="ghost" onClick={() => setEditing(true)} aria-label="Edit phase"><Pencil className="size-4" /></Button>
                <Button size="icon" variant="ghost" onClick={onDelete} className="text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></Button>
              </>
            )}
            <Button size="icon" variant="ghost" onClick={onToggle} aria-label="Toggle">
              <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
            </Button>
          </div>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden"
          >
            <div className="px-5 pb-5 border-t border-border/60 pt-4 space-y-2">
              {phase.tasks.map((t) => (
                <TaskRow key={t.id} task={t} onOpen={onOpenTask} />
              ))}
              <div className="flex gap-2 pt-1">
                <Input
                  placeholder="Add a task…"
                  value={newTask}
                  onChange={(e) => setNewTask(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && newTask.trim()) {
                      onAddTask(newTask.trim());
                      setNewTask("");
                    }
                  }}
                />
                <Button
                  variant="outline"
                  onClick={() => {
                    if (newTask.trim()) {
                      onAddTask(newTask.trim());
                      setNewTask("");
                    }
                  }}
                >
                  <Plus className="size-4 mr-1" /> Add
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
