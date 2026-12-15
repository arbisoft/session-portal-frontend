/** @jest-environment node */
import { NextRequest, NextResponse } from "next/server";

import { GET as data } from "@/app/bff/[...path]/route";
import { GET as video } from "@/app/bff/video/[slug]/route";
import { middleware } from "@/middleware";

import { clearAccessCookies, readAccessCookie, writeAccessCookie } from "./authCookie";
import { apiUpstreamOrigin } from "./upstream";

const { env } = process;
const now = Date.UTC(2026, 0, 8);
const jwt = (id: number) => `x.${Buffer.from(JSON.stringify({ exp: now / 1000 + 42, id })).toString("base64url")}.x`;
const legacy = jwt(1);
const preferred = jwt(2);
const request = (cookie: string, path = "/videos") =>
  new NextRequest(`https://portal.test${path}`, { headers: { cookie, "x-requested-with": "session-portal" } });
const both = (cookie: string) =>
  Promise.all([
    data(request(cookie), { params: Promise.resolve({ path: ["events", "all"] }) }),
    video(request(cookie), { params: Promise.resolve({ slug: "demo" }) }),
  ]);
const mockFetch = jest.fn();
global.fetch = mockFetch;

function expectCleared(response: Response) {
  const cookies = response.headers.get("set-cookie")?.split(/,\s*(?=(?:__Host-)?access=)/) ?? [];
  expect(cookies).toHaveLength(2);
  for (const name of ["__Host-access", "access"]) {
    const header = cookies.find((line) => line.startsWith(name + "=;"));
    for (const attribute of ["Path=/", "Max-Age=0", "Secure", "HttpOnly", "SameSite=strict"]) {
      expect(header).toContain(attribute);
    }
    expect(header).not.toContain("Domain");
  }
}

beforeEach(() => {
  process.env = { ...env, AUTH_COOKIE_HTTPS: "1", AUTH_LEGACY_WRITES_STOPPED_AT: "2026-01-01T00:00:01Z" };
  jest.spyOn(Date, "now").mockReturnValue(now);
  mockFetch.mockReset().mockImplementation(async () => new Response(null));
});

afterEach(() => {
  process.env = env;
  jest.restoreAllMocks();
});

it("should preserve sole legacy access through repeated concurrent page, data and video requests", async () => {
  const cookie = `access=${legacy}`;
  for (const response of [middleware(request(cookie)), ...(await both(cookie)), ...(await both(cookie))]) {
    expect(response.status).toBe(200);
    expect(response.headers.has("set-cookie")).toBe(false);
  }
  for (const [, options] of mockFetch.mock.calls) expect(options.headers.get("authorization")).toBe(`Bearer ${legacy}`);
});

it("should never downgrade on either 401 and allow login after cleanup", async () => {
  mockFetch.mockImplementation(async () => new Response(null, { status: 401 }));
  const cookie = `__Host-access=${preferred}; access=${legacy}`;
  expect(middleware(request(cookie, "/login")).status).toBe(307);
  for (const response of await both(cookie)) expectCleared(response);
  expect(mockFetch).toHaveBeenCalledTimes(2);
  for (const [, options] of mockFetch.mock.calls) expect(options.headers.get("authorization")).toBe(`Bearer ${preferred}`);
  expect(middleware(request("", "/login")).status).toBe(200);
});

it("should clear even an empty preferred cookie without falling back", async () => {
  const cookie = `access=${legacy}; __Host-access=`;
  for (const response of [middleware(request(cookie)), ...(await both(cookie))]) expectCleared(response);
  expect(mockFetch).not.toHaveBeenCalled();
});

it("should ignore legacy after exactly seven days", async () => {
  process.env.AUTH_COOKIE_WRITE_LEGACY = "1";
  jest.spyOn(Date, "now").mockReturnValue(now + 1000);
  const cookie = `access=${legacy}`;
  expect(middleware(request(cookie)).status).toBe(307);
  for (const response of await both(cookie)) expect(response.status).toBe(401);
  expect(mockFetch).not.toHaveBeenCalled();
});

it("should replace legacy at HTTPS login and clear both at logout", () => {
  const response = new NextResponse();
  writeAccessCookie(response.cookies, preferred);
  expect(response.cookies.get("__Host-access")).toMatchObject({ value: preferred, secure: true, maxAge: 42 });
  expect(response.cookies.get("access")?.maxAge).toBe(0);
  clearAccessCookies(response.cookies);
  expectCleared(response);
});

it("should read legacy access and write only legacy when migration settings are absent", async () => {
  delete process.env.AUTH_COOKIE_WRITE_LEGACY;
  delete process.env.AUTH_LEGACY_WRITES_STOPPED_AT;
  const cookie = `access=${legacy}`;
  for (const response of [middleware(request(cookie)), ...(await both(cookie))]) {
    expect(response.status).toBe(200);
    expect(response.headers.has("set-cookie")).toBe(false);
  }
  const login = new NextResponse();
  writeAccessCookie(login.cookies, preferred);
  expect(login.cookies.get("access")).toMatchObject({ value: preferred, secure: true, maxAge: 42 });
  expect(login.cookies.get("__Host-access")).toMatchObject({ value: "", secure: true, maxAge: 0 });
});

it("should support the reader-first stage and preserve credentials on transport failures", async () => {
  delete process.env.AUTH_LEGACY_WRITES_STOPPED_AT;
  process.env.AUTH_COOKIE_WRITE_LEGACY = "1";
  const response = new NextResponse();
  writeAccessCookie(response.cookies, legacy);
  expect(response.cookies.get("access")).toMatchObject({ value: legacy, secure: true, maxAge: 42 });
  expect(response.cookies.get("__Host-access")).toMatchObject({ value: "", secure: true, maxAge: 0 });
  mockFetch.mockRejectedValue(new Error("Unavailable"));
  for (const failed of await both(`access=${legacy}`)) {
    expect(failed.status).toBe(502);
    expect(failed.headers.has("set-cookie")).toBe(false);
  }
});

it.each(["", "typo", "2026-01-01", "2026-02-30T00:00:00Z"])("should reject an invalid stop time %j", (time) => {
  process.env.AUTH_LEGACY_WRITES_STOPPED_AT = time;
  expect(() => readAccessCookie(request(`__Host-access=${preferred}`).cookies)).toThrow("AUTH_LEGACY_WRITES_STOPPED_AT");
  expect(() => writeAccessCookie(new NextResponse().cookies, preferred)).toThrow("AUTH_LEGACY_WRITES_STOPPED_AT");
});

it.each(["https://portal.test", "http://localhost:1234", "http://127.0.0.1:8000", "http://[::1]"])(
  "should allow the upstream %s",
  (origin) => {
    process.env.API_UPSTREAM_ORIGIN = origin;
    expect(apiUpstreamOrigin()).toBe(origin);
  }
);

it.each([
  "https://example.test/path",
  "https://user@example.test",
  "http://example.test",
  "http://127.0.0.1.example.test",
  "http://10.0.0.1",
  "ftp://localhost",
])("should reject the upstream %s", (origin) => {
  process.env.API_UPSTREAM_ORIGIN = origin;
  expect(apiUpstreamOrigin).toThrow();
});
