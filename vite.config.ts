import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // The Node server owns login and /api; in development Vite forwards to a running one.
  server: { proxy: { "/api": "http://127.0.0.1:8480", "/auth": "http://127.0.0.1:8480" } },
  test: { include: ["test/**/*.test.ts"], testTimeout: 60_000 },
});
