import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  // Vercel에 이미 이 이름으로 등록돼 있어 그대로 읽는다.
  envPrefix: "NEXT_PUBLIC_",
  server: { port: Number(process.env.PORT) || 3000 },
  test: { environment: "jsdom", include: ["src/**/*.test.{ts,tsx}"] },
});
