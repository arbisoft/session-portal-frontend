import { expect, test, type Page } from "@playwright/test";

const local = process.env.MEDIA_ACCEPTANCE === "local";
const staging = process.env.MEDIA_ACCEPTANCE === "staging" && !process.env.CI;
const phase = process.env.MEDIA_PHASE;
const mode = process.env.MEDIA_MODE;
const slug = local ? "demo" : (process.env.MEDIA_SLUG ?? "");
const cue = local ? "Sample cue" : (process.env.MEDIA_CUE ?? "");
const variants = local ? ["LOCAL"] : ["LEGACY_NGINX", "LEGACY_DIRECT", "PHASE1_NGINX", "PHASE1_DIRECT"];

test.skip(!staging && !local, "Requires explicit local or operator staging opt-in");

async function signIn(page: Page, origin: string) {
  if (local) {
    await page.context().route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.hostname === "accounts.google.com" && url.pathname === "/gsi/client") {
        return route.fulfill({
          contentType: "application/javascript",
          body: `window.google = { accounts: { oauth2: { initTokenClient: ({ callback }) => ({
            requestAccessToken: () => callback({ access_token: "local-fixture" })
          }) } } };`,
        });
      }
      return route.abort();
    });
  }
  await page.goto(origin + "/login");
  const action = page.waitForResponse(
    (response) =>
      response.url().startsWith(origin + "/login") &&
      response.request().method() === "POST" &&
      !!response.request().headers()["next-action"]
  );
  await page.getByTestId("login-button").click();
  expect((await action).ok()).toBe(true);
  await page.waitForURL(origin + "/videos");
}

async function card(page: Page, signed: boolean, legacy: boolean) {
  const image = page.locator(`a[href="/videos/${slug}"]`).getByTestId("video-card-image").first();
  await image.scrollIntoViewIfNeeded();
  await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
  const valid = await image.evaluate(
    (node: HTMLImageElement, options) => {
      const src = new URL(node.currentSrc);
      const optimized = src.pathname === "/_next/image";
      const actual = optimized ? new URL(src.searchParams.get("url") ?? "", location.href) : src;
      return options.signed
        ? (options.legacy || !optimized) && actual.searchParams.has("st") && actual.pathname.includes("/thumbnail/")
        : actual.pathname.startsWith("/media/thumbnails/");
    },
    { signed, legacy }
  );
  expect(valid).toBe(true);
}

async function heldSearch(page: Page, origin: string, signed: boolean) {
  const hold = 7 * 24 * 60 * 60 * 1000 + 60000;
  test.setTimeout(hold + 15 * 60 * 1000);
  const other = await page.context().newPage();
  await other.goto(page.url());
  await card(other, signed, true);
  const violations = new Set<string>();
  for (const tab of [page, other]) {
    tab.on("request", (request) => {
      const url = new URL(request.url());
      if (request.isNavigationRequest() || url.pathname.startsWith("/_next/static/chunks/"))
        violations.add("new document or chunk");
      if (/localhost|127\.|\[::1\]|https?:\/\//i.test(url.hostname + url.pathname)) violations.add("invalid origin");
    });
  }
  // This opt-in gate must outlive the real server JWT, including while the workstation is idle.
  await page.waitForTimeout(hold);
  const nextPage = async (tab: Page) => {
    const response = tab.waitForResponse(
      (reply) => {
        const url = new URL(reply.url());
        return url.pathname === "/bff/events/all" && Number(url.searchParams.get("page")) > 1;
      },
      { timeout: 30000 }
    );
    await tab.bringToFront();
    await tab.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    return response;
  };
  expect((await nextPage(page)).status()).toBe(401);
  const login = await page.context().newPage();
  await signIn(login, origin);
  await login.close();
  expect((await nextPage(other)).status()).toBe(200);
  const next = other.locator(`a[href="/videos/${process.env.MEDIA_PAGE_TWO_SLUG}"]`).getByTestId("video-card-image");
  await next.scrollIntoViewIfNeeded();
  await expect.poll(() => next.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect([...violations]).toEqual([]);
  await other.close();
}

async function streamChecks(page: Page) {
  const result = await page.evaluate(async (id) => {
    const url = "/bff/video/" + id;
    const head = await fetch(url, { method: "HEAD" });
    const etag = head.headers.get("etag") ?? "";
    const seek = await fetch(url, { headers: { Range: "bytes=128-255", "If-Range": etag } });
    const bytes = seek.status === 206 ? (await seek.arrayBuffer()).byteLength : 0;
    const changed = JSON.stringify("definitely-not-current");
    const stale = await fetch(url, { headers: { Range: "bytes=128-255", "If-Range": changed } });
    await stale.body?.cancel();
    const rejected = await fetch(url, { headers: { Range: "bytes=128-255", "If-Match": changed } });
    return {
      head: head.status,
      strong: /^".+"$/.test(etag),
      ranges: head.headers.get("accept-ranges"),
      seek: seek.status,
      bytes,
      range: seek.headers.get("content-range"),
      stale: stale.status,
      rejected: rejected.status,
      errorBytes: (await rejected.arrayBuffer()).byteLength,
    };
  }, slug);
  expect(result).toEqual({
    head: 200,
    strong: true,
    ranges: "bytes",
    seek: 206,
    bytes: 128,
    range: expect.stringMatching(/^bytes 128-255\/\d+$/),
    stale: 200,
    rejected: 412,
    errorBytes: 0,
  });
}

for (const variant of variants) {
  test.describe(`${variant} / ${phase} / ${mode}`, () => {
    test("should serve media from login through conditional playback", async ({ page }) => {
      const legacy = variant.startsWith("LEGACY");
      const signed = phase !== "2a";
      const origin = local ? "https://portal.test:4443" : (process.env[`MEDIA_${variant}`] ?? "");
      expect(["2a", "2b", "rollback"]).toContain(phase);
      expect(["django", "xaccel"]).toContain(mode);
      expect(slug).toMatch(/^[-\w]+$/);
      expect(cue).toBeTruthy();
      expect(new URL(origin).origin).toBe(origin);
      expect(origin.startsWith("https://")).toBe(true);

      if (staging) {
        const origins = variants.map((name) => process.env[`MEDIA_${name}`]);
        expect(new Set(origins).size).toBe(4);
        expect(process.env.MEDIA_LEGACY_CHUNK).not.toEqual(process.env.MEDIA_PHASE1_CHUNK);
      }
      const issues = new Set<string>();
      let listLoaded = false;
      let actualStream = false;
      let caption = false;
      let chunk = false;
      const expectedChunk = process.env[legacy ? "MEDIA_LEGACY_CHUNK" : "MEDIA_PHASE1_CHUNK"];
      page.on("request", (request) => {
        const url = new URL(request.url());
        if (/^(?:127\.|localhost$|\[::1\]$|0\.0\.0\.0$)/i.test(url.hostname)) issues.add("loopback");
        if (/https?(?::|%3a)(?:\/|%2f){2}/i.test(url.pathname)) issues.add("double origin");
        if (url.pathname === "/_next/image") {
          const target = new URL(url.searchParams.get("url") ?? "", origin);
          if (/^(?:127\.|localhost$|\[::1\]$)/i.test(target.hostname)) issues.add("optimized loopback");
          if (/https?:\/\//i.test(target.pathname)) issues.add("optimized double origin");
          if (!legacy && target.searchParams.has("st")) issues.add("optimized grant");
        }
        if (expectedChunk && url.pathname.endsWith("/" + expectedChunk)) chunk = true;
      });
      page.on("response", (response) => {
        const url = new URL(response.url());
        if (!response.ok()) return;
        if (url.pathname === "/bff/events/all") listLoaded = true;
        if (url.pathname === "/bff/video/" + slug && response.request().resourceType() === "media") actualStream = true;
        if (url.pathname.includes("/captions/")) {
          const mime = response.headers()["content-type"] ?? "";
          caption =
            url.searchParams.has("st") === signed &&
            (mime.startsWith("text/vtt") || (!signed && mime.startsWith("application/x-subrip")));
        }
      });

      try {
        await signIn(page, origin);
        if (local) {
          const names = (await page.context().cookies(origin)).map(({ name }) => name);
          expect(names).toContain("access");
          expect(names).not.toContain("__Host-access");
        }
        await card(page, signed, legacy);
        expect(listLoaded).toBe(true);
        await page.goto(origin + "/videos/results?search=" + encodeURIComponent(process.env.MEDIA_SEARCH ?? "Demo"));
        await card(page, signed, legacy);
        if (legacy && process.env.MEDIA_HOLD === "1") {
          expect(process.env.MEDIA_PAGE_TWO_SLUG).toMatch(/^[-\w]+$/);
          await heldSearch(page, origin, signed);
        }
        if (legacy) {
          await page.reload();
          await card(page, signed, legacy);
        }
        await page.goto(origin + "/videos/" + slug);
        const poster = page.locator("img.vds-poster");
        await expect.poll(() => poster.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
        expect(await poster.evaluate((img: HTMLImageElement) => new URL(img.src).searchParams.has("st"))).toBe(signed);
        await page.locator("video").evaluate(async (video: HTMLVideoElement) => {
          video.muted = true;
          await video.play();
        });
        await expect(page.getByText(cue, { exact: true }).first()).toBeVisible();
        expect(caption).toBe(true);
        expect(actualStream).toBe(true);
        if (!local) expect(chunk, "Expected archived or Phase-1 chunk was not loaded").toBe(true);
        await streamChecks(page);
        if (!legacy && signed) {
          await page.reload();
          await expect.poll(() => poster.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
        }
        if (signed || process.env.MEDIA_REMOVED === "3a") {
          const aliases = local
            ? ["/media/videos/demo.mp4", "/media/captions/demo.srt", "/media/thumbnails/demo.png"]
            : [process.env.MEDIA_RAW_VIDEO, process.env.MEDIA_RAW_CAPTION, process.env.MEDIA_RAW_THUMB];
          const removed = phase === "rollback" || process.env.MEDIA_REMOVED === "3b" || local ? aliases : aliases.slice(0, 1);
          for (const alias of removed) {
            expect(!!alias && /^\/media\/(videos|captions|thumbnails)\//.test(alias)).toBe(true);
            const status = await page.evaluate(
              async (path) => (await fetch(path, { method: "HEAD", redirect: "manual" })).status,
              alias!
            );
            expect([403, 404, 410]).toContain(status);
          }
        }
      } finally {
        expect([...issues]).toEqual([]);
      }
    });
  });
}
