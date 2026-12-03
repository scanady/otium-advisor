import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { planStore } from "./server/planStore.ts";

export default defineConfig({
  // PLAN_FILE points the app at another plan; `npm run sample` uses a made-up household.
  // Names this build, so an answer kept by one build is never read by another (see src/jobCache.ts).
  define: { __BUILD_ID__: JSON.stringify(String(Date.now())) },
  plugins: [react(), planStore(process.env.PLAN_FILE ?? "data/plan.json")],
  server: {
    // Bound to this machine only; nothing on the network can reach it.
    host: "127.0.0.1",
    port: 5317,
    open: true,
    watch: { ignored: ["**/data/**", "**/.sample/**"] },
  },
});
