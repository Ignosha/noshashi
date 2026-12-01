import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { noshxPages } from "../../vite.noshx";

/*
 * One IIFE bundle per run; build.mjs runs it for each entry
 * (OPERATOR_ENTRY = plus | menubar) into OPERATOR_OUT.
 */
const entry = process.env.OPERATOR_ENTRY === "menubar" ? "menubar" : "plus";
export default defineConfig({
  // The NOSHX page index reads site/ from the root.
  root: path.resolve(__dirname, "../.."),
  logLevel: "warn",
  plugins: [react(), noshxPages()],
  resolve: { alias: { "@": path.resolve(__dirname, "../../src") } },
  define: { __APP_VERSION__: JSON.stringify("operator"), "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: process.env.OPERATOR_OUT ?? path.resolve(__dirname, "../ui"),
    emptyOutDir: false,
    target: "safari15",
    minify: process.env.OPERATOR_DEBUG ? false : "esbuild",
    copyPublicDir: false,
    reportCompressedSize: false,
    lib: { entry: path.resolve(__dirname, `src/${entry}.tsx`), formats: ["iife"], name: `operator_${entry}`, fileName: () => `${entry}.js` },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
