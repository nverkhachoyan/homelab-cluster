import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const HUB_URL = "http://127.0.0.1:8080";

export default defineConfig({
  root: "web",
  build: { outDir: "../dist/web", emptyOutDir: true },
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { "/api": HUB_URL, "/speak": HUB_URL, "/announce": HUB_URL },
  },
});
