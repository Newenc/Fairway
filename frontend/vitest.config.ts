import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
    env: { VITE_CHAIN_ID: "31337", VITE_SUPABASE_URL: "", VITE_SUPABASE_ANON_KEY: "" },
    restoreMocks: true,
  },
});
