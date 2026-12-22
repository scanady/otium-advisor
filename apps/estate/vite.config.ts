import path from "node:path";
import { PlanFiles } from "@kumiren/local-server/planFiles";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { estateStore } from "./server/estateStore.ts";

/** The Kumiren folder: where data/ is, whichever folder the app is started from. */
const folder = path.resolve(import.meta.dirname, "../..");
/** The same folder the freedom app uses, so the two share the household's facts. PLAN_FILE points both at another. */
const files = new PlanFiles(process.env.PLAN_FILE ?? path.join(folder, "data/plan.json"));

export default defineConfig({
  plugins: [react(), estateStore(files, folder)],
  // This machine only, like the freedom app; see apps/freedom/vite.config.ts.
  server: { host: "127.0.0.1", port: 5321, watch: { ignored: ["**/data/**", "**/.sample/**"] } },
  preview: { host: "127.0.0.1", port: 5321, strictPort: true, allowedHosts: [".ts.net"] },
});
