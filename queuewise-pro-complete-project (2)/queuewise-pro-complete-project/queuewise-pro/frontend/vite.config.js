import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Trailing slashes ensure browser refreshes on /services, /counters,
// /customers, /notifications, /feedback, and /analytics load React, not raw JSON.
const BACKEND = "http://localhost:8086";

export default defineConfig({
  plugins: [react()],
  define: {
    global: "globalThis",
  },
  optimizeDeps: {
    esbuildOptions: {
      define: {
        global: "globalThis",
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/ws": {
        target: BACKEND,
        changeOrigin: true,
        ws: true,
      },
      "/api/": { target: BACKEND, changeOrigin: true },
      "/service/": { target: BACKEND, changeOrigin: true },
      "/serviceedge/": { target: BACKEND, changeOrigin: true },
      "/counter/": { target: BACKEND, changeOrigin: true },
      "/tokenreadiness/": { target: BACKEND, changeOrigin: true },
      "/tokens/": { target: BACKEND, changeOrigin: true },
      "/token-events/": { target: BACKEND, changeOrigin: true },
      "/service-sequences/": { target: BACKEND, changeOrigin: true },
      "/wait-predictions/": { target: BACKEND, changeOrigin: true },
      "/customer/": { target: BACKEND, changeOrigin: true },
      "/notification/": { target: BACKEND, changeOrigin: true },
      "/feedback/": { target: BACKEND, changeOrigin: true },
      "/analytics/": { target: BACKEND, changeOrigin: true },
    },
  },
});
