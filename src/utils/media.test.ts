import { getVideoStreamUrl, isGrant, mediaUrl, validSlug } from "./media";

it.each(["/media/thumbnails/1.png", "/api/v1/poster.webp?st=a%2Bb", "http://localhost:1234/captions/en.vtt?st=1"])(
  "should return allowed media %s byte for byte",
  (url) => expect(mediaUrl(url)).toBe(url)
);

it.each([
  "//evil.test/x",
  "/\\evil.test",
  "/\nevil",
  "file:///x",
  "https://localhost:1234/a",
  "http://localhost:1234.evil/x",
  "http://user@localhost:1234/x",
  "http://localhost/x",
  "data:image/png,abc",
  "thumb.jpg",
  "http://[",
])("should reject untrusted media %s", (url) => expect(mediaUrl(url)).toBeUndefined());

it("should distinguish signed media and reject reserved or malformed slugs", () => {
  expect(isGrant("/api/v1/poster?width=320&st=1")).toBe(true);
  expect(isGrant("/media/captions/a.srt")).toBe(false);
  expect(validSlug("results")).toBe(false);
  expect(validSlug("../other")).toBe(false);
  expect(validSlug("a".repeat(256))).toBe(false);
  expect(getVideoStreamUrl("intro-1")).toBe("/bff/video/intro-1");
});
