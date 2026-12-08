import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { noshxPages } from "../../vite.noshx";

/*
 * One IIFE bundle per run; build.mjs runs it for each entry
 * (OPERATOR_ENTRY = plus | menubar) into OPERATOR_OUT.
 */
const entry = process.env.OPERATOR_ENTRY === "menubar" ? "menubar" : "plus";

/*
 * voice-glow renders its CSS as text in a <style> element, which the
 * window's CSP refuses. This points that one element at CssSheet
 * (src/cssSheet.tsx), which applies the same CSS through the CSSOM. The
 * package is pinned to an exact version; if its build changes shape the
 * patch stops the build instead of shipping an unstyled glow.
 */
function voiceGlowCss(): Plugin {
  const marker = 'te("style", {';
  return {
    name: "operator-voice-glow-css",
    transform(code, id) {
      if (!id.replace(/\\/g, "/").endsWith("/node_modules/voice-glow/dist/index.es.js")) return null;
      if (code.split(marker).length !== 2) throw new Error("voice-glow: its <style> element has moved; update voiceGlowCss in vite.config.mts");
      const sheet = JSON.stringify(path.resolve(__dirname, "src/cssSheet.tsx"));
      return { code: `import { CssSheet as __OperatorCssSheet } from ${sheet};\n` + code.replace(marker, "te(__OperatorCssSheet, {"), map: null };
    },
  };
}
export default defineConfig({
  // The NOSHX page index reads site/ from the root.
  root: path.resolve(__dirname, "../.."),
  logLevel: "warn",
  plugins: [react(), noshxPages(), voiceGlowCss()],
  resolve: { alias: { "@": path.resolve(__dirname, "../../src") } },
  define: { __APP_VERSION__: JSON.stringify("operator"), "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: process.env.OPERATOR_OUT ?? path.resolve(__dirname, "../ui"),
    emptyOutDir: false,
    target: "safari15",
    minify: "esbuild",
    copyPublicDir: false,
    reportCompressedSize: false,
    lib: { entry: path.resolve(__dirname, `src/${entry}.tsx`), formats: ["iife"], name: `operator_${entry}`, fileName: () => `${entry}.js` },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
