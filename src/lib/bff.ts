import { NextResponse } from "next/server";

import { clearAccessCookies } from "./authCookie";

export const jsonResponse = (body: object, status: number) =>
  new NextResponse(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export function bffResponse(upstream: Response, headers: Headers, head = false) {
  headers.set("cache-control", "private, no-store");
  const response = new NextResponse(head ? null : upstream.body, { status: upstream.status, headers });
  if (upstream.status === 401) clearAccessCookies(response.cookies);
  return response;
}

export function unauthorized(token?: string) {
  const response = jsonResponse({ message: "Authentication credentials were not provided." }, 401);
  if (token === "") clearAccessCookies(response.cookies);
  return response;
}
