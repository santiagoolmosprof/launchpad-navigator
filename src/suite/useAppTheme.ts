import { useLayoutEffect } from "react";

/**
 * Marca el <html> con el id de la app activa para que src/index.css aplique su tema.
 * Se hace en <html> (y no en un div) para que los menús y diálogos que se montan en
 * <body> también reciban los colores de la app.
 */
export function useAppTheme(app: string, title?: string) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const prevApp = root.dataset.app;
    const prevTitle = document.title;
    root.dataset.app = app;
    if (title) document.title = title;
    return () => {
      if (prevApp) root.dataset.app = prevApp;
      else delete root.dataset.app;
      document.title = prevTitle;
    };
  }, [app, title]);
}
