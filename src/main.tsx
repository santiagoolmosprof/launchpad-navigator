import { createRoot } from "react-dom/client";
import "./index.css";
import { initTheme } from "./suite/theme";
import { initLocale } from "./suite/i18n";
import { initPwa } from "./suite/pwa/pwa";

initTheme();
initPwa();
// El idioma se carga antes que la app para que los textos de los módulos salgan traducidos.
void initLocale().then(async () => {
  const { default: App } = await import("./App.tsx");
  createRoot(document.getElementById("root")!).render(<App />);
});
