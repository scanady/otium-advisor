import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { planStore } from "./server/planStore.ts";

export default defineConfig({
  plugins: [react(), planStore("data/plan.json")],
  server: {
    // Bound to this machine only; nothing on the network can reach it.
    host: "127.0.0.1",
    port: 5317,
    open: true,
    watch: { ignored: ["**/data/**"] },
  },
});
