import { defineConfig, loadEnv } from "vite";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";

const root = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig(({ command, mode }) => {
  const port = process.env.PORT || loadEnv(mode, root, "PORT").PORT || "3001";
  return {
    plugins: [react()],
    server:
      command === "serve"
        ? {
            proxy: {
              "/api": `http://localhost:${port}`
            }
          }
        : undefined
  };
});
