import "@fontsource-variable/hanken-grotesk";
// Global tokens first, so page stylesheets (imported by the pages) can refine them.
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
