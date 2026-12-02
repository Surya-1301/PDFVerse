import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  base: "/",

  preview: {
    host: "127.0.0.1",
  },

  plugins: [
    tanstackStart({
      prerender: {
        concurrency: 1,
        retryCount: 2,
        retryDelay: 500,
      },
      spa: {
        enabled: true,
        prerender: {
          outputPath: "/index.html",
          crawlLinks: true,
          retryCount: 2,
          retryDelay: 500,
        },
      },
    }),
    react(),
    tsconfigPaths(),
    tailwindcss(),
  ],
});