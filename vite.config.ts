import { defineConfig } from "vite";

// dist/ est le paquet Foundry complet : public/ (module.json, lang/) y est copié tel quel.
export default defineConfig({
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: true,
    lib: {
      entry: "src/main.ts",
      formats: ["es"],
      fileName: () => "main.js",
      cssFileName: "main"
    },
    rollupOptions: {
      // un seul fichier ESM : Foundry ne résout pas les imports npm nus
      output: { inlineDynamicImports: true }
    }
  }
});
