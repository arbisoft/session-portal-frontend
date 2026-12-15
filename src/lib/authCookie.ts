import type { NextRequest, NextResponse } from "next/server";

import { getJwtExpiry } from "@/utils/utils";

const HOST = "__Host-access";
const LEGACY = "access";
const WEEK = 7 * 24 * 60 * 60 * 1000;
type CookieWriter = Pick<NextResponse["cookies"], "set">;

const secure = () => process.env.NODE_ENV === "production" || process.env.AUTH_COOKIE_HTTPS === "1";
const stoppedAt = () => Date.parse(process.env.AUTH_LEGACY_WRITES_STOPPED_AT ?? "");
const writesLegacy = () =>
  !secure() || ((process.env.AUTH_COOKIE_WRITE_LEGACY ?? "1") === "1" && !process.env.AUTH_LEGACY_WRITES_STOPPED_AT);

export function readAccessCookie(cookies: NextRequest["cookies"]) {
  if (secure()) {
    const preferred = cookies.get(HOST);
    if (preferred) return preferred.value;

    const withinWindow = Date.now() < stoppedAt() + WEEK;
    if (!writesLegacy() && !withinWindow) return undefined;
  }
  return cookies.get(LEGACY)?.value;
}

function setCookie(cookies: CookieWriter, name: string, value = "", maxAge = 0) {
  cookies.set(name, value, { httpOnly: true, sameSite: "strict", path: "/", secure: secure(), maxAge });
}

export function clearAccessCookies(cookies: CookieWriter) {
  if (secure()) setCookie(cookies, HOST);
  setCookie(cookies, LEGACY);
}

export function writeAccessCookie(cookies: CookieWriter, token: string) {
  const exp = getJwtExpiry(token);
  const maxAge = Math.floor((exp ?? 0) - Date.now() / 1000);
  if (!Number.isSafeInteger(maxAge) || maxAge <= 0) throw new Error("Invalid access token expiry");

  if (writesLegacy()) {
    if (secure()) setCookie(cookies, HOST, token, maxAge);
    setCookie(cookies, LEGACY, token, maxAge);
  } else {
    setCookie(cookies, HOST, token, maxAge);
    setCookie(cookies, LEGACY);
  }
}
