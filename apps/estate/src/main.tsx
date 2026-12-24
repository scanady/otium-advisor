import "@fontsource-variable/mona-sans/standard.css";
import "@fontsource-variable/newsreader/wght.css";
import "@fontsource-variable/newsreader/wght-italic.css";
// The look every Kumiren app shares, then this one's own.
import "@kumiren/ui/theme.css";
import "@kumiren/ui/controls.css";
import "@kumiren/ui/app.css";
import "./estate.css";
import { startAppearance } from "@kumiren/ui/appearance";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";

startAppearance();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
