import { useStore } from "@/lib/store";
import { useMemo, useState } from "react";
import { Task } from "@/lib/types";
import { TaskRow } from "@/components/launchflow/TaskRow";
import { TaskDrawer } from "@/components/launchflow/TaskDrawer";
import { Input } from "@/components/ui/input";
import { Search } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isToday, isAfter, isBefore, startOfDay } from "date-fns";

type Filter = "all" | "today" | "upcoming" | "completed" | "overdue" | "blocked";

export default function Tasks() {
  const { allTasks, phases } = useStore();
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<"phase" | "deadline" | "status">("phase");
  const [q, setQ] = useState("");
  const [openTask, setOpenTask] = useState<Task | null>(null);

  const filtered = useMemo(() => {
    const now = new Date();
    const today = startOfDay(now);
    let list = allTasks.filter((t) => {
      if (q && !t.title.toLowerCase().includes(q.toLowerCase())) return false;
      const d = t.deadline ? new Date(t.deadline) : null;
      switch (filter) {
        case "today": return d ? isToday(d) : false;
        case "upcoming": return !t.completed && d ? isAfter(d, today) : false;
        case "completed": return t.completed;
        case "overdue": return !t.completed && d ? isBefore(d, today) : false;
        case "blocked": return t.status === "blocked";
        default: return true;
      }
    });
    list = [...list].sort((a, b) => {
      if (sort === "deadline") {
        return (a.deadline ? new Date(a.deadline).getTime() : Infinity) - (b.deadline ? new Date(b.deadline).getTime() : Infinity);
      }
      if (sort === "status") return a.status.localeCompare(b.status);
      const pa = phases.findIndex((p) => p.id === a.phaseId);
      const pb = phases.findIndex((p) => p.id === b.phaseId);
      return pa - pb;
    });
    return list;
  }, [allTasks, filter, q, sort, phases]);

  const grouped = useMemo(() => {
    if (sort !== "phase") return null;
    const map = new Map<string, Task[]>();
    filtered.forEach((t) => {
      if (!map.has(t.phaseId)) map.set(t.phaseId, []);
      map.get(t.phaseId)!.push(t);
    });
    return Array.from(map.entries());
  }, [filtered, sort]);

  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "today", label: "Today" },
    { id: "upcoming", label: "Upcoming" },
    { id: "completed", label: "Completed" },
    { id: "overdue", label: "Overdue" },
    { id: "blocked", label: "Blocked" },
  ];

  return (
    <div className="p-6 lg:p-10 max-w-5xl mx-auto space-y-6 animate-fade-in">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Tasks</h1>
        <p className="text-muted-foreground mt-1">Filter, search and edit every task across all phases.</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input placeholder="Search tasks…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
        </div>
        <Select value={sort} onValueChange={(v: any) => setSort(v)}>
          <SelectTrigger className="w-[160px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="phase">Sort by phase</SelectItem>
            <SelectItem value="deadline">Sort by deadline</SelectItem>
            <SelectItem value="status">Sort by status</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {filters.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-full border transition-colors ${
              filter === f.id ? "bg-primary text-primary-foreground border-primary" : "border-border bg-card hover:bg-muted"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {grouped ? (
        <div className="space-y-6">
          {grouped.map(([phaseId, tasks]) => {
            const phase = phases.find((p) => p.id === phaseId);
            return (
              <section key={phaseId}>
                <div className="text-xs uppercase tracking-wider text-muted-foreground mb-2 px-1">{phase?.title}</div>
                <div className="space-y-2">
                  {tasks.map((t) => (
                    <TaskRow key={t.id} task={t} onOpen={setOpenTask} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((t) => {
            const phase = phases.find((p) => p.id === t.phaseId);
            return <TaskRow key={t.id} task={t} onOpen={setOpenTask} showPhase phaseTitle={phase?.title} />;
          })}
        </div>
      )}

      {filtered.length === 0 && (
        <div className="text-center text-sm text-muted-foreground py-12 border border-dashed rounded-xl">No tasks match.</div>
      )}

      <TaskDrawer task={openTask} open={!!openTask} onOpenChange={(o) => !o && setOpenTask(null)} />
    </div>
  );
}
