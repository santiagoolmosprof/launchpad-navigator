import { useStore } from "@/lib/store";
import { useMemo, useState } from "react";
import { TaskRow } from "@/components/launchflow/TaskRow";
import { TaskDrawer } from "@/components/launchflow/TaskDrawer";
import { Task } from "@/lib/types";
import { startOfDay, isBefore, isToday, addDays, isAfter, format, isSameDay, differenceInCalendarDays } from "date-fns";

export default function CalendarPage() {
  const { allTasks, phases } = useStore();
  const [openTask, setOpenTask] = useState<Task | null>(null);

  const today = startOfDay(new Date());
  const weekEnd = addDays(today, 7);

  const overdue = allTasks.filter((t) => !t.completed && t.deadline && isBefore(new Date(t.deadline), today));
  const dueToday = allTasks.filter((t) => !t.completed && t.deadline && isToday(new Date(t.deadline)));
  const thisWeek = allTasks.filter((t) => !t.completed && t.deadline && isAfter(new Date(t.deadline), today) && isBefore(new Date(t.deadline), weekEnd));
  const later = allTasks.filter((t) => !t.completed && t.deadline && isAfter(new Date(t.deadline), weekEnd));

  const grouped = useMemo(() => {
    const map = new Map<string, Task[]>();
    [...later].sort((a, b) => new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime()).forEach((t) => {
      const key = format(new Date(t.deadline!), "yyyy-MM-dd");
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(t);
    });
    return Array.from(map.entries());
  }, [later]);

  return (
    <div className="p-6 lg:p-10 max-w-4xl mx-auto space-y-8 animate-fade-in">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Deadlines</h1>
        <p className="text-muted-foreground mt-1">What's coming up next.</p>
      </div>

      <Bucket title="Overdue" tone="destructive" tasks={overdue} phases={phases} onOpen={setOpenTask} />
      <Bucket title="Due today" tone="warning" tasks={dueToday} phases={phases} onOpen={setOpenTask} />
      <Bucket title="This week" tone="primary" tasks={thisWeek} phases={phases} onOpen={setOpenTask} />

      <section>
        <h2 className="text-sm font-semibold tracking-tight mb-3">Upcoming</h2>
        <div className="space-y-5">
          {grouped.length === 0 && <p className="text-sm text-muted-foreground">Nothing scheduled later.</p>}
          {grouped.map(([date, tasks]) => (
            <div key={date}>
              <div className="text-xs uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-2">
                <span>{format(new Date(date), "EEE, MMM d")}</span>
                <span className="text-[10px] text-muted-foreground/60">· in {differenceInCalendarDays(new Date(date), today)}d</span>
              </div>
              <div className="space-y-2">
                {tasks.map((t) => {
                  const ph = phases.find((p) => p.id === t.phaseId);
                  return <TaskRow key={t.id} task={t} onOpen={setOpenTask} showPhase phaseTitle={ph?.title} />;
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      <TaskDrawer task={openTask} open={!!openTask} onOpenChange={(o) => !o && setOpenTask(null)} />
    </div>
  );
}

function Bucket({ title, tasks, tone, phases, onOpen }: { title: string; tasks: Task[]; tone: "destructive" | "warning" | "primary"; phases: any[]; onOpen: (t: Task) => void }) {
  if (!tasks.length) return null;
  const toneClass = tone === "destructive" ? "bg-destructive-soft text-destructive" : tone === "warning" ? "bg-warning-soft text-warning" : "bg-primary-soft text-primary";
  return (
    <section>
      <div className="flex items-center gap-2 mb-3">
        <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
        <span className={`text-[11px] px-2 py-0.5 rounded-full ${toneClass}`}>{tasks.length}</span>
      </div>
      <div className="space-y-2">
        {tasks.map((t) => {
          const ph = phases.find((p) => p.id === t.phaseId);
          return <TaskRow key={t.id} task={t} onOpen={onOpen} showPhase phaseTitle={ph?.title} />;
        })}
      </div>
    </section>
  );
}
