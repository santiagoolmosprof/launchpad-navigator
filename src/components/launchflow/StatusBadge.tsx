import { cn } from "@/lib/utils";
import { PhaseStatus, TaskStatus } from "@/lib/types";

const labels: Record<string, string> = {
  todo: "Not started",
  in_progress: "In progress",
  blocked: "Blocked",
  done: "Done",
};

const styles: Record<string, string> = {
  todo: "bg-muted text-muted-foreground",
  in_progress: "bg-accent-soft text-accent",
  blocked: "bg-destructive-soft text-destructive",
  done: "bg-success-soft text-success",
};

export function StatusBadge({ status, className }: { status: PhaseStatus | TaskStatus; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium",
        styles[status],
        className
      )}
    >
      <span className="size-1.5 rounded-full bg-current opacity-70" />
      {labels[status]}
    </span>
  );
}
