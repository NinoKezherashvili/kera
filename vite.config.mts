import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

export default defineConfig({
  root: "src/renderer",
  base: "/",
  publicDir: resolve(import.meta.dirname, "static"),
  plugins: [react()],
  build: {
    outDir: resolve(import.meta.dirname, "dist/renderer"),
    emptyOutDir: true,
    chunkSizeWarningLimit: 3000,
    rolldownOptions: {
      input: {
        index: resolve(import.meta.dirname, "src/renderer/index.html"),
        alert: resolve(import.meta.dirname, "src/renderer/alert.html"),
        bubble: resolve(import.meta.dirname, "src/renderer/bubble.html"),
      },
    },
  },
});
