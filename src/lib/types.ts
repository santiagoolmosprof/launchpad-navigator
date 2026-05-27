export type TaskStatus = "todo" | "in_progress" | "blocked" | "done";
export type PhaseStatus = "todo" | "in_progress" | "blocked" | "done";
export type Priority = "low" | "medium" | "high";

export interface Task {
  id: string;
  phaseId: string;
  title: string;
  description?: string;
  status: TaskStatus;
  deadline?: string;
  priority: Priority;
  completed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Phase {
  id: string;
  title: string;
  description: string;
  status: PhaseStatus;
  deadline?: string;
  order: number;
  tasks: Task[];
}

export interface Note {
  id: string;
  title: string;
  body: string;
}

export interface Settings {
  projectName: string;
  launchDate?: string;
  currency: string;
  theme: "light" | "dark";
}
