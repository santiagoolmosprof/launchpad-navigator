import { lazy, Suspense } from "react";
import { useAppTheme } from "@/suite/useAppTheme";

import { tt } from "@/suite/i18n";
const Editor = lazy(() => import("./editor/Editor"));

function Loading() {
  return (
    <div className="vs-app grid place-items-center text-[12px]">
      <span className="vs-muted">{tt("Cargando Vector…")}</span>
    </div>
  );
}

export default function VectorApp() {
  useAppTheme("vector", "Vector · Atelier");
  return (
    <Suspense fallback={<Loading />}>
      <Editor />
    </Suspense>
  );
}
