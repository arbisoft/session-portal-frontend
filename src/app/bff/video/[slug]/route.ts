import { NextRequest } from "next/server";

import { readAccessCookie } from "@/lib/authCookie";
import { bffResponse, jsonResponse, unauthorized } from "@/lib/bff";
import { apiUpstreamOrigin } from "@/lib/upstream";

const REQUEST_HEADERS = ["range", "if-range", "if-match"];
const RESPONSE_HEADERS = [
  "content-type",
  "content-length",
  "content-range",
  "accept-ranges",
  "etag",
  "last-modified",
  "content-disposition",
  "x-content-type-options",
];

type RouteContext = { params: Promise<{ slug: string }> };

// Native video requests cannot attach the generic BFF's custom guard header.
async function stream(request: NextRequest, { params }: RouteContext) {
  const { slug } = await params;
  if (!/^[-a-zA-Z0-9_]{1,255}$/.test(slug)) return jsonResponse({ message: "Invalid video" }, 400);

  const token = readAccessCookie(request.cookies);
  if (!token) return unauthorized(token);

  const headers = new Headers({ Authorization: `Bearer ${token}`, "accept-encoding": "identity" });
  for (const name of REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  try {
    const upstream = await fetch(`${apiUpstreamOrigin()}/api/v1/events/videoasset/${slug}/stream/`, {
      method: request.method,
      headers,
      redirect: "manual",
      cache: "no-store",
      signal: request.signal,
    });
    const forwarded = new Headers();
    for (const name of RESPONSE_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) forwarded.set(name, value);
    }
    // nginx can supply an HTML error page for a failed precondition.
    if (upstream.status === 412) {
      await upstream.body?.cancel?.();
      forwarded.delete("content-type");
      forwarded.delete("content-range");
      forwarded.set("content-length", "0");
      return bffResponse(upstream, forwarded, true);
    }
    return bffResponse(upstream, forwarded, request.method === "HEAD");
  } catch {
    return new Response(null, { status: request.signal?.aborted ? 499 : 502 });
  }
}

export { stream as GET, stream as HEAD };
export const dynamic = "force-dynamic";
