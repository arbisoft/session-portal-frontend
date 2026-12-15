import { API_PROXY_PREFIX, PUBLIC_API_ORIGIN } from "@/constants/constants";

export function mediaUrl(value?: string | null): string | undefined {
  if (!value || /[\\\r\n\t]/.test(value)) return undefined;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  if (!/^https?:\/\/[^/]/i.test(value)) return undefined;
  try {
    const url = new URL(value);
    if (url.origin === new URL(PUBLIC_API_ORIGIN).origin && !url.username && !url.password) return value;
  } catch {
    return undefined;
  }
}

export const isGrant = (value?: string) => !!value && new URL(value, "https://portal.invalid").searchParams.has("st");
export const validSlug = (value?: string): value is string =>
  !!value && /^[-a-zA-Z0-9_]{1,255}$/.test(value) && value !== "results";
export const getVideoStreamUrl = (slug: string) => `${API_PROXY_PREFIX}/video/${encodeURIComponent(slug)}`;
