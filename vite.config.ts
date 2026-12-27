import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  base: "/",

  resolve: {
    tsconfigPaths: true,
  },

  server: {
    port: 3000,
  },

  preview: {
    host: "127.0.0.1",
    port: 3000,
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
    tailwindcss(),
  ],
});