import { defineConfig } from "@playwright/test";

import config from "./playwright.config";

const local = process.env.MEDIA_ACCEPTANCE === "local";

export default defineConfig({
  ...config,
  testDir: "./playwright-tests/media",
  webServer: undefined,
  retries: 0,
  workers: 1,
  timeout: local ? 60000 : 300000,
  reporter: "line",
  use: {
    trace: "off",
    screenshot: "off",
    video: "off",
    headless: local,
    ...(local && {
      ignoreHTTPSErrors: true,
      launchOptions: {
        executablePath: process.env.MEDIA_CHROMIUM_PATH,
        args: ["--host-resolver-rules=MAP portal.test 127.0.0.1", "--no-proxy-server"],
      },
    }),
  },
});
