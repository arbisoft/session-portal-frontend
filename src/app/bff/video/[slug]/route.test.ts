/** @jest-environment node */
import { NextRequest } from "next/server";

import { GET, HEAD } from "./route";

const etag = JSON.stringify("v1");
const mockFetch = jest.fn();
global.fetch = mockFetch;
const context = (slug = "demo-1") => ({ params: Promise.resolve({ slug }) });
const request = (method = "GET") =>
  new NextRequest("https://portal.test/bff/video/demo-1?st=ignored", {
    method,
    headers: { cookie: "access=token", range: "bytes=2-3", "if-range": etag, "if-match": etag, "x-accel-capable": "1" },
  });
beforeEach(() => mockFetch.mockReset());

it.each(["GET", "HEAD"])("should stream %s with validators and range metadata", async (method) => {
  mockFetch.mockResolvedValue(
    new Response(method === "GET" ? "12" : null, {
      status: 206,
      headers: { "content-length": "2", "content-range": "bytes 2-3/9", etag: etag, "set-cookie": "bad=1" },
    })
  );
  const response = await (method === "HEAD" ? HEAD : GET)(request(method), context());
  const [url, options] = mockFetch.mock.calls[0];
  expect(url).toBe("http://localhost:1234/api/v1/events/videoasset/demo-1/stream/");
  expect(options.method).toBe(method);
  expect(Object.fromEntries(options.headers)).toEqual({
    "accept-encoding": "identity",
    authorization: "Bearer token",
    range: "bytes=2-3",
    "if-range": etag,
    "if-match": etag,
  });
  expect(response.status).toBe(206);
  expect(response.headers.get("content-range")).toBe("bytes 2-3/9");
  expect(response.headers.get("etag")).toBe(etag);
  expect(response.headers.has("set-cookie")).toBe(false);
  expect(await response.text()).toBe(method === "GET" ? "12" : "");
});

it("should preserve 412 without forwarding an nginx HTML body", async () => {
  mockFetch.mockResolvedValue(new Response("error", { status: 412 }));
  const response = await GET(request(), context());
  expect(response.status).toBe(412);
  expect(await response.text()).toBe("");
});

it("should reject invalid slugs without fetching", async () => {
  expect((await GET(request(), context("../test"))).status).toBe(400);
  expect(mockFetch).not.toHaveBeenCalled();
});
