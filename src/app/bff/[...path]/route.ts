import { NextRequest } from "next/server";

import { API_PROXY_GUARD_HEADER, API_PROXY_GUARD_VALUE, WATCH_PROGRESS_ENABLED } from "@/constants/constants";
import { readAccessCookie } from "@/lib/authCookie";
import { bffResponse, jsonResponse, unauthorized } from "@/lib/bff";
import { apiUpstreamOrigin } from "@/lib/upstream";

const FORWARDED_REQUEST_HEADERS = ["accept", "accept-language", "content-type"];
const DROPPED_RESPONSE_HEADERS = ["content-encoding", "content-length", "transfer-encoding", "connection", "set-cookie"];

type RouteContext = { params: Promise<{ path: string[] }> };

// BFF proxy: the browser never sees the access token. It is read from the HttpOnly cookie here
// and attached as a Bearer header. Backend endpoints all end with a trailing slash, which Next
// strips from catch-all params, so it is re-appended before the query string.
async function proxy(request: NextRequest, { params }: RouteContext): Promise<Response> {
  const { path } = await params;

  if (path.some((segment) => segment === "." || segment === ".." || segment.includes("\\"))) {
    return jsonResponse({ message: "Invalid path" }, 400);
  }

  if (request.headers.get(API_PROXY_GUARD_HEADER) !== API_PROXY_GUARD_VALUE) {
    return jsonResponse({ message: "Forbidden" }, 403);
  }

  if (!WATCH_PROGRESS_ENABLED && path[0] === "me" && path[1] === "progress") {
    return jsonResponse({ message: "Progress sync disabled" }, 403);
  }

  const token = readAccessCookie(request.cookies);
  if (!token) return unauthorized(token);

  const headers = new Headers({ Authorization: `Bearer ${token}` });
  FORWARDED_REQUEST_HEADERS.forEach((name) => {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  });

  const hasBody = request.method !== "GET" && request.method !== "HEAD";

  try {
    const target = `${apiUpstreamOrigin()}/api/v1/${path.map(encodeURIComponent).join("/")}/${request.nextUrl.search}`;
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      redirect: "manual",
      cache: "no-store",
    });

    const responseHeaders = new Headers(upstream.headers);
    DROPPED_RESPONSE_HEADERS.forEach((name) => responseHeaders.delete(name));

    return bffResponse(upstream, responseHeaders);
  } catch {
    return jsonResponse({ message: "Upstream service unavailable" }, 502);
  }
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };

export const dynamic = "force-dynamic";
