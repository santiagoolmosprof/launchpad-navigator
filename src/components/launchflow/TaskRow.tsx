import { motion } from "framer-motion";
import { Task } from "@/lib/types";
import { useStore } from "@/lib/store";
import { Check, Trash2, Calendar as CalIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";

interface Props {
  task: Task;
  onOpen?: (t: Task) => void;
  showPhase?: boolean;
  phaseTitle?: string;
}

export function TaskRow({ task, onOpen, showPhase, phaseTitle }: Props) {
  const { toggleTask, deleteTask } = useStore();
  const overdue = !task.completed && task.deadline && new Date(task.deadline) < new Date();
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      className="group flex items-center gap-3 rounded-lg border border-border/60 bg-card px-3 py-2.5 hover:border-border-strong hover:shadow-soft transition-all"
    >
      <button
        onClick={() => toggleTask(task.id)}
        className={cn(
          "size-5 shrink-0 rounded-md border flex items-center justify-center transition-all",
          task.completed
            ? "bg-gradient-to-br from-primary to-accent border-transparent text-primary-foreground animate-pop"
            : "border-border-strong hover:border-primary hover:bg-primary-soft"
        )}
        aria-label="Toggle complete"
      >
        {task.completed && <Check className="size-3.5" strokeWidth={3} />}
      </button>
      <button
        onClick={() => onOpen?.(task)}
        className="flex-1 min-w-0 text-left"
      >
        <div className={cn("text-sm font-medium truncate", task.completed && "line-through text-muted-foreground")}>
          {task.title}
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          {showPhase && phaseTitle && (
            <span className="text-[11px] text-muted-foreground">{phaseTitle}</span>
          )}
          {task.deadline && (
            <span className={cn("inline-flex items-center gap-1 text-[11px]", overdue ? "text-destructive" : "text-muted-foreground")}>
              <CalIcon className="size-3" />
              {format(new Date(task.deadline), "MMM d")}
            </span>
          )}
          {task.priority === "high" && (
            <span className="text-[10px] uppercase tracking-wide text-destructive font-medium">High</span>
          )}
        </div>
      </button>
      <button
        onClick={() => deleteTask(task.id)}
        className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-opacity"
        aria-label="Delete"
      >
        <Trash2 className="size-4" />
      </button>
    </motion.div>
  );
}
