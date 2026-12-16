import "@fontsource-variable/mona-sans/standard.css";
// Global tokens first, so page stylesheets (imported by the pages) can refine them.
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
