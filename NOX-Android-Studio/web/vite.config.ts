import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";

import pkg from "./package.json" with { type: "json" };

export default defineConfig({
  base: "./",
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: { host: "0.0.0.0", port: 5173 },
  resolve: { tsconfigPaths: true },
  plugins: [TanStackRouterVite(), tailwindcss(), react()],
});
