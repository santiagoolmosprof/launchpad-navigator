import { useStore } from "@/lib/store";
import { ProgressRing } from "@/components/launchflow/ProgressRing";
import { TaskRow } from "@/components/launchflow/TaskRow";
import { TaskDrawer } from "@/components/launchflow/TaskDrawer";
import { StatusBadge } from "@/components/launchflow/StatusBadge";
import { useMemo, useState } from "react";
import { Task } from "@/lib/types";
import { format, differenceInDays, isAfter } from "date-fns";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { CheckCircle2, Circle, Clock, Flag, ArrowRight, Sparkles } from "lucide-react";

const motivational = (pct: number) => {
  if (pct === 0) return "Today is the start line.";
  if (pct < 25) return "You're building momentum.";
  if (pct < 50) return "Foundations are forming nicely.";
  if (pct < 75) return "You're getting closer.";
  if (pct < 100) return "Final stretch — keep going.";
  return "Launch ready. 🎉";
};

export default function Dashboard() {
  const { phases, allTasks, overallProgress, phaseProgress, settings } = useStore();
  const [openTask, setOpenTask] = useState<Task | null>(null);

  const completed = allTasks.filter((t) => t.completed).length;
  const remaining = allTasks.length - completed;
  const activePhase = phases.find((p) => p.status === "in_progress") || phases.find((p) => phaseProgress(p.id) < 100) || phases[0];

  const upcoming = useMemo(
    () =>
      [...allTasks]
        .filter((t) => !t.completed && t.deadline)
        .sort((a, b) => new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime()),
    [allTasks]
  );
  const nextDeadline = upcoming[0];
  const todaysFocus = upcoming.slice(0, 5);

  const daysToLaunch = settings.launchDate ? differenceInDays(new Date(settings.launchDate), new Date()) : null;

  return (
    <div className="p-6 lg:p-10 max-w-7xl mx-auto space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Launch dashboard</h1>
          <p className="text-muted-foreground mt-1">{motivational(overallProgress)}</p>
        </div>
        {settings.launchDate && (
          <div className="rounded-xl border border-border/60 bg-card px-4 py-3 shadow-soft">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Target launch</div>
            <div className="text-sm font-semibold">{format(new Date(settings.launchDate), "MMM d, yyyy")}</div>
            {daysToLaunch !== null && (
              <div className="text-[11px] text-primary mt-0.5">{daysToLaunch > 0 ? `${daysToLaunch} days to go` : "Launch day!"}</div>
            )}
          </div>
        )}
      </div>

      {/* Hero card */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-2xl border border-border/60 bg-card shadow-soft"
      >
        <div className="absolute inset-0 gradient-soft opacity-70" />
        <div className="relative grid lg:grid-cols-[auto,1fr] gap-8 p-8">
          <div className="flex items-center justify-center">
            <ProgressRing value={overallProgress} size={180} label="Launch progress" />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 self-center">
            <Stat icon={<CheckCircle2 className="size-4 text-success" />} label="Completed" value={completed} />
            <Stat icon={<Circle className="size-4 text-muted-foreground" />} label="Remaining" value={remaining} />
            <Stat icon={<Flag className="size-4 text-primary" />} label="Active phase" value={activePhase?.title || "—"} small />
            <Stat
              icon={<Clock className="size-4 text-accent" />}
              label="Next deadline"
              value={nextDeadline ? format(new Date(nextDeadline.deadline!), "MMM d") : "—"}
            />
          </div>
        </div>
      </motion.div>

      {/* Timeline */}
      <Section title="Phase timeline" right={<Link to="/roadmap" className="text-xs text-primary inline-flex items-center gap-1 hover:underline">Open roadmap <ArrowRight className="size-3" /></Link>}>
        <div className="overflow-x-auto scrollbar-thin">
          <div className="flex gap-3 min-w-max pb-1">
            {phases.map((p, i) => {
              const pct = phaseProgress(p.id);
              return (
                <Link
                  to="/roadmap"
                  key={p.id}
                  className="group relative w-56 shrink-0 rounded-xl border border-border/60 bg-card p-4 hover:border-primary/40 hover:shadow-soft transition-all"
                >
                  <div className="flex items-center justify-between">
                    <div className="text-[11px] text-muted-foreground">Phase {i + 1}</div>
                    <StatusBadge status={p.status} />
                  </div>
                  <div className="mt-1 font-medium text-sm leading-snug line-clamp-2">{p.title}</div>
                  <div className="mt-3 h-1.5 rounded-full bg-muted overflow-hidden">
                    <div className="h-full gradient-primary transition-all" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground">
                    <span>{p.tasks.filter((t) => t.completed).length}/{p.tasks.length} tasks</span>
                    <span>{pct}%</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </Section>

      <div className="grid lg:grid-cols-3 gap-6">
        <Section title="Today's focus" className="lg:col-span-2" right={<Link to="/tasks" className="text-xs text-primary hover:underline inline-flex items-center gap-1">All tasks <ArrowRight className="size-3" /></Link>}>
          <div className="space-y-2">
            {todaysFocus.length === 0 && (
              <div className="text-sm text-muted-foreground py-8 text-center">All caught up. Add a task or pick the next phase to attack.</div>
            )}
            {todaysFocus.map((t) => {
              const ph = phases.find((p) => p.id === t.phaseId);
              return <TaskRow key={t.id} task={t} onOpen={setOpenTask} showPhase phaseTitle={ph?.title} />;
            })}
          </div>
        </Section>

        <Section title="Progress by phase">
          <div className="space-y-3">
            {phases.map((p) => {
              const pct = phaseProgress(p.id);
              return (
                <div key={p.id}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="truncate pr-2">{p.title}</span>
                    <span className="text-muted-foreground tabular-nums">{pct}%</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-muted overflow-hidden">
                    <div className="h-full gradient-primary transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Section>
      </div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="rounded-2xl border border-border/60 bg-card p-6 flex items-center gap-4 shadow-soft"
      >
        <div className="size-10 rounded-xl gradient-primary flex items-center justify-center shadow-glow">
          <Sparkles className="size-5 text-primary-foreground" />
        </div>
        <div className="flex-1">
          <div className="text-sm font-medium">{motivational(overallProgress)}</div>
          <div className="text-xs text-muted-foreground mt-0.5">
            {completed} tasks done · {remaining} remaining · {phases.filter((p) => phaseProgress(p.id) === 100).length} phases complete
          </div>
        </div>
      </motion.div>

      <TaskDrawer task={openTask} open={!!openTask} onOpenChange={(o) => !o && setOpenTask(null)} />
    </div>
  );
}

function Section({ title, children, right, className = "" }: { title: string; children: React.ReactNode; right?: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-border/60 bg-card p-5 shadow-soft ${className}`}>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

function Stat({ icon, label, value, small }: { icon: React.ReactNode; label: string; value: React.ReactNode; small?: boolean }) {
  return (
    <div className="rounded-xl border border-border/60 bg-surface/70 backdrop-blur p-4">
      <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
        {icon} {label}
      </div>
      <div className={`mt-1.5 font-semibold ${small ? "text-base" : "text-2xl"} tracking-tight truncate`}>{value}</div>
    </div>
  );
}
