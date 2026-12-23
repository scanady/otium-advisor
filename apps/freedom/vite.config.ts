import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { assistant } from "./server/assistant/plugin.ts";
import { PlanFiles } from "@kumiren/local-server/planFiles";
import { planStore } from "./server/planStore.ts";

/** The Kumiren folder: where data/ and scripts/ are, whichever folder the app is started from. */
const folder = path.resolve(import.meta.dirname, "../..");
/** Where the plan is. PLAN_FILE points the app at another one; `npm run sample` uses a made-up household. */
const files = new PlanFiles(process.env.PLAN_FILE ?? path.join(folder, "data/plan.json"));

export default defineConfig({
  // Names this build, so an answer kept by one build is never read by another (see src/jobCache.ts).
  define: { __BUILD_ID__: JSON.stringify(String(Date.now())) },
  plugins: [react(), planStore(files, folder), assistant(files, folder)],
  server: {
    // Bound to this machine only; nothing on the network can reach it.
    host: "127.0.0.1",
    port: 5317,
    watch: { ignored: ["**/data/**", "**/.sample/**"] },
  },
  // `vite preview` serves the built app the same way; the Docker image runs it (see Dockerfile). Besides this
  // machine it answers its Tailscale name (`tailscale serve`); the plan store applies the same rule (server/planStore.ts).
  preview: { host: "127.0.0.1", port: 5317, strictPort: true, allowedHosts: [".ts.net"] },
});
