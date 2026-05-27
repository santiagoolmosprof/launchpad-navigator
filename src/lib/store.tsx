import { createContext, useContext, useEffect, useMemo, useState, ReactNode, useCallback } from "react";
import { Phase, Task, Note, Settings, TaskStatus, Priority } from "@/lib/types";
import { buildDefaultPhases, defaultNotes } from "@/lib/defaultData";
import confetti from "canvas-confetti";

const LS_KEY = "launchflow_v1";

interface State {
  phases: Phase[];
  notes: Note[];
  settings: Settings;
}

interface Ctx extends State {
  phaseProgress: (phaseId: string) => number;
  overallProgress: number;
  allTasks: Task[];
  toggleTask: (taskId: string) => void;
  updateTask: (taskId: string, patch: Partial<Task>) => void;
  addTask: (phaseId: string, title: string) => void;
  deleteTask: (taskId: string) => void;
  updatePhase: (phaseId: string, patch: Partial<Phase>) => void;
  addPhase: (title: string) => void;
  deletePhase: (phaseId: string) => void;
  updateNote: (id: string, patch: Partial<Note>) => void;
  addNote: (title: string) => void;
  deleteNote: (id: string) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  resetData: () => void;
  exportData: () => string;
}

const StoreContext = createContext<Ctx | null>(null);

const initialState = (): State => {
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
  }
  return {
    phases: buildDefaultPhases(),
    notes: defaultNotes,
    settings: {
      projectName: "LaunchFlow",
      launchDate: new Date(Date.now() + 1000 * 60 * 60 * 24 * 90).toISOString(),
      currency: "GBP",
      theme: "light",
    },
  };
};

const phaseProgressOf = (p: Phase) => {
  if (!p.tasks.length) return 0;
  return Math.round((p.tasks.filter((t) => t.completed).length / p.tasks.length) * 100);
};

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(initialState);

  useEffect(() => {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
  }, [state]);

  useEffect(() => {
    if (state.settings.theme === "dark") document.documentElement.classList.add("dark");
    else document.documentElement.classList.remove("dark");
  }, [state.settings.theme]);

  const celebratePhase = useCallback(() => {
    confetti({
      particleCount: 140,
      spread: 80,
      origin: { y: 0.6 },
      colors: ["#7c6cf2", "#5b8def", "#22c98a", "#f6c43c"],
    });
  }, []);

  const toggleTask = useCallback((taskId: string) => {
    setState((s) => {
      const phases = s.phases.map((p) => {
        if (!p.tasks.some((t) => t.id === taskId)) return p;
        const tasks = p.tasks.map((t) =>
          t.id === taskId
            ? { ...t, completed: !t.completed, status: !t.completed ? ("done" as TaskStatus) : ("todo" as TaskStatus), updatedAt: new Date().toISOString() }
            : t
        );
        const newP = { ...p, tasks };
        const prevPct = phaseProgressOf(p);
        const newPct = phaseProgressOf(newP);
        if (prevPct < 100 && newPct === 100) {
          setTimeout(celebratePhase, 80);
        } else if (prevPct !== newPct && tasks.find((t) => t.id === taskId)?.completed) {
          // micro pop
          confetti({ particleCount: 24, spread: 40, startVelocity: 22, origin: { y: 0.7 }, colors: ["#7c6cf2", "#5b8def"] });
        }
        if (newPct === 100) newP.status = "done";
        else if (newPct > 0) newP.status = "in_progress";
        else newP.status = "todo";
        return newP;
      });
      return { ...s, phases };
    });
  }, [celebratePhase]);

  const updateTask = useCallback((taskId, patch) => {
    setState((s) => ({
      ...s,
      phases: s.phases.map((p) => ({
        ...p,
        tasks: p.tasks.map((t) => (t.id === taskId ? { ...t, ...patch, updatedAt: new Date().toISOString() } : t)),
      })),
    }));
  }, []);

  const addTask = useCallback((phaseId, title) => {
    setState((s) => ({
      ...s,
      phases: s.phases.map((p) =>
        p.id === phaseId
          ? {
              ...p,
              tasks: [
                ...p.tasks,
                {
                  id: `task_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                  phaseId,
                  title,
                  description: "",
                  status: "todo",
                  priority: "medium",
                  completed: false,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                } as Task,
              ],
            }
          : p
      ),
    }));
  }, []);

  const deleteTask = useCallback((taskId) => {
    setState((s) => ({
      ...s,
      phases: s.phases.map((p) => ({ ...p, tasks: p.tasks.filter((t) => t.id !== taskId) })),
    }));
  }, []);

  const updatePhase = useCallback((phaseId, patch) => {
    setState((s) => ({ ...s, phases: s.phases.map((p) => (p.id === phaseId ? { ...p, ...patch } : p)) }));
  }, []);

  const addPhase = useCallback((title) => {
    setState((s) => ({
      ...s,
      phases: [
        ...s.phases,
        {
          id: `phase_${Date.now()}`,
          title,
          description: "",
          status: "todo",
          order: s.phases.length,
          tasks: [],
        },
      ],
    }));
  }, []);

  const deletePhase = useCallback((phaseId) => {
    setState((s) => ({ ...s, phases: s.phases.filter((p) => p.id !== phaseId) }));
  }, []);

  const updateNote = useCallback((id, patch) => {
    setState((s) => ({ ...s, notes: s.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)) }));
  }, []);
  const addNote = useCallback((title) => {
    setState((s) => ({ ...s, notes: [...s.notes, { id: `note_${Date.now()}`, title, body: "" }] }));
  }, []);
  const deleteNote = useCallback((id) => {
    setState((s) => ({ ...s, notes: s.notes.filter((n) => n.id !== id) }));
  }, []);
  const updateSettings = useCallback((patch) => {
    setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
  }, []);
  const resetData = useCallback(() => {
    localStorage.removeItem(LS_KEY);
    setState(initialState());
  }, []);
  const exportData = useCallback(() => JSON.stringify(state, null, 2), [state]);

  const allTasks = useMemo(() => state.phases.flatMap((p) => p.tasks), [state.phases]);

  const overallProgress = useMemo(() => {
    if (!allTasks.length) return 0;
    return Math.round((allTasks.filter((t) => t.completed).length / allTasks.length) * 100);
  }, [allTasks]);

  const value: Ctx = {
    ...state,
    phaseProgress: (id) => {
      const p = state.phases.find((p) => p.id === id);
      return p ? phaseProgressOf(p) : 0;
    },
    overallProgress,
    allTasks,
    toggleTask,
    updateTask,
    addTask,
    deleteTask,
    updatePhase,
    addPhase,
    deletePhase,
    updateNote,
    addNote,
    deleteNote,
    updateSettings,
    resetData,
    exportData,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used within StoreProvider");
  return ctx;
}

export function priorityColor(p: Priority) {
  return p === "high" ? "destructive" : p === "low" ? "muted" : "warning";
}
