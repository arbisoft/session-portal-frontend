import "server-only";

export function apiUpstreamOrigin() {
  const origin = new URL(process.env.API_UPSTREAM_ORIGIN ?? "");
  const loopback = ["localhost", "[::1]"].includes(origin.hostname) || /^127(\.\d{1,3}){3}$/.test(origin.hostname);
  const allowed = origin.protocol === "https:" || (origin.protocol === "http:" && loopback);
  if (!allowed || origin.href !== origin.origin + "/") {
    throw new Error("API_UPSTREAM_ORIGIN requires a bare HTTPS origin or HTTP loopback");
  }
  return origin.origin;
}
