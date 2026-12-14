import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Build goes to ../static, which FastAPI already serves at /static (index.html is served at "/").
export default defineConfig({
  plugins: [react()],
  base: "/static/",
  build: { outDir: "../static", emptyOutDir: true },
  server: { proxy: { "/api": "http://127.0.0.1:8000" } },
});
