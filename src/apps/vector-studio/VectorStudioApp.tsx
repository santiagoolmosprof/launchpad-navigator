import { lazy, Suspense } from "react";
import { useAppTheme } from "@/suite/useAppTheme";

const Editor = lazy(() => import("./editor/Editor"));

function Loading() {
  return (
    <div className="vs-app grid place-items-center text-[12px]">
      <span className="vs-muted">Cargando Vector Studio…</span>
    </div>
  );
}

export default function VectorStudioApp() {
  useAppTheme("vector-studio", "Vector Studio · Atelier");
  return (
    <Suspense fallback={<Loading />}>
      <Editor />
    </Suspense>
  );
}
