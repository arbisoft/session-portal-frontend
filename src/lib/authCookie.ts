import type { NextRequest, NextResponse } from "next/server";

import { getJwtExpiry } from "@/utils/utils";

const HOST = "__Host-access";
const LEGACY = "access";
const WEEK = 7 * 24 * 60 * 60 * 1000;
type CookieWriter = Pick<NextResponse["cookies"], "set">;

const secure = () => process.env.NODE_ENV === "production" || process.env.AUTH_COOKIE_HTTPS === "1";
function stoppedAt() {
  const value = process.env.AUTH_LEGACY_WRITES_STOPPED_AT;
  if (value === undefined) return undefined;
  const time = Date.parse(value);
  if (!Number.isFinite(time) || new Date(time).toISOString().replace(".000Z", "Z") !== value) {
    throw new Error("AUTH_LEGACY_WRITES_STOPPED_AT must be a UTC timestamp (YYYY-MM-DDTHH:mm:ssZ)");
  }
  return time;
}

const writesLegacy = (stop: number | undefined) =>
  !secure() || (stop === undefined && (process.env.AUTH_COOKIE_WRITE_LEGACY ?? "1") === "1");

export function readAccessCookie(cookies: NextRequest["cookies"]) {
  const stop = stoppedAt();
  if (secure()) {
    const preferred = cookies.get(HOST);
    if (preferred) return preferred.value;

    const withinWindow = stop !== undefined && Date.now() < stop + WEEK;
    if (!writesLegacy(stop) && !withinWindow) return undefined;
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

  if (writesLegacy(stoppedAt())) {
    if (secure()) setCookie(cookies, HOST);
    setCookie(cookies, LEGACY, token, maxAge);
  } else {
    setCookie(cookies, HOST, token, maxAge);
    setCookie(cookies, LEGACY);
  }
}
