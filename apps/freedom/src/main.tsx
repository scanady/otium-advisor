import "@fontsource-variable/mona-sans/standard.css";
// Tokens and controls first, then the shell, so page stylesheets (imported by the pages) can refine them.
import "@kumiren/ui/theme.css";
import "@kumiren/ui/controls.css";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { startAppearance } from "./appearance";
import { moveOldStorageKeys } from "./storageKeys";

moveOldStorageKeys();
startAppearance();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
