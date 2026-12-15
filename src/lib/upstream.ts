import "server-only";

export function apiUpstreamOrigin() {
  const origin = new URL(process.env.API_UPSTREAM_ORIGIN ?? "");
  if (!["https:", "http:"].includes(origin.protocol) || origin.href !== origin.origin + "/") {
    throw new Error("API_UPSTREAM_ORIGIN must be an HTTP(S) origin");
  }
  return origin.origin;
}
