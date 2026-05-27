import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Task, TaskStatus, Priority } from "@/lib/types";
import { useStore } from "@/lib/store";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import { Trash2 } from "lucide-react";

interface Props {
  task: Task | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}

export function TaskDrawer({ task, open, onOpenChange }: Props) {
  const { updateTask, deleteTask, phases } = useStore();
  if (!task) return null;
  const phase = phases.find((p) => p.id === task.phaseId);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-md overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="text-base text-muted-foreground font-normal">{phase?.title}</SheetTitle>
        </SheetHeader>
        <div className="mt-4 space-y-5">
          <div>
            <Label className="text-xs text-muted-foreground">Title</Label>
            <Input
              value={task.title}
              onChange={(e) => updateTask(task.id, { title: e.target.value })}
              className="mt-1 text-lg font-medium border-0 px-0 focus-visible:ring-0 shadow-none"
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Description</Label>
            <Textarea
              value={task.description || ""}
              onChange={(e) => updateTask(task.id, { description: e.target.value })}
              placeholder="Add some context…"
              className="mt-1 min-h-[120px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-muted-foreground">Status</Label>
              <Select value={task.status} onValueChange={(v: TaskStatus) => updateTask(task.id, { status: v, completed: v === "done" })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todo">Not started</SelectItem>
                  <SelectItem value="in_progress">In progress</SelectItem>
                  <SelectItem value="blocked">Blocked</SelectItem>
                  <SelectItem value="done">Done</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">Priority</Label>
              <Select value={task.priority} onValueChange={(v: Priority) => updateTask(task.id, { priority: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Deadline</Label>
            <Input
              type="date"
              value={task.deadline ? format(new Date(task.deadline), "yyyy-MM-dd") : ""}
              onChange={(e) => updateTask(task.id, { deadline: e.target.value ? new Date(e.target.value).toISOString() : undefined })}
              className="mt-1"
            />
          </div>
          <div className="pt-4 border-t flex justify-between">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => { deleteTask(task.id); onOpenChange(false); }}
              className="text-destructive hover:text-destructive hover:bg-destructive-soft"
            >
              <Trash2 className="size-4 mr-1.5" /> Delete task
            </Button>
            <Button size="sm" onClick={() => onOpenChange(false)}>Done</Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
