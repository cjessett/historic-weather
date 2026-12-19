import { defineConfig } from "@playwright/test";
export default defineConfig({
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 25000,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4175/historic-weather/",
    launchOptions: { executablePath: process.env.CHROME_PATH },
  },
  webServer: {
    command:
      "npx vite preview --host 127.0.0.1 --port 4175 --strictPort --base /historic-weather/",
    url: "http://127.0.0.1:4175/historic-weather/",
  },
});
