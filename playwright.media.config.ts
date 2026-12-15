import { defineConfig } from "@playwright/test";

import config from "./playwright.config";

const local = process.env.MEDIA_ACCEPTANCE === "local";

export default defineConfig({
  ...config,
  testDir: "./playwright-tests/media",
  webServer: local
    ? {
        command: "node --experimental-strip-types playwright-tests/media/local.ts",
        url: "https://127.0.0.1:4443/login",
        ignoreHTTPSErrors: true,
        reuseExistingServer: false,
      }
    : undefined,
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
        args: ["--host-resolver-rules=MAP portal.test 127.0.0.1, MAP * ~NOTFOUND", "--no-proxy-server"],
      },
    }),
  },
});
