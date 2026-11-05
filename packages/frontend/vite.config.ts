import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const monorepoRoot = path.resolve(dir, "../..");

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // Treat the shared package as app source so Vite transpiles its TS.
      "@treasury/shared": path.resolve(dir, "../shared/src/index.ts"),
      "@": path.resolve(dir, "src"),
    },
  },
  server: {
    port: 5173,
    fs: { allow: [monorepoRoot] },
  },
});
