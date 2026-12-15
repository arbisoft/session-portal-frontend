// Synthetic upstream for the production Next server. All listeners are loopback-only.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createServer as createSecureServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";

import next from "next";

if (process.env.MEDIA_ACCEPTANCE !== "local") throw new Error("Requires MEDIA_ACCEPTANCE=local");
const host = "127.0.0.1";
process.env.API_UPSTREAM_ORIGIN = "http://127.0.0.1:48001";
const signed = process.env.MEDIA_PHASE !== "2a";
const thumbnail = signed ? "/api/v1/thumbnail/demo.png?st=fixture" : "/media/thumbnails/demo.png";
const captions = signed ? "/api/v1/captions/demo.vtt?st=fixture" : "/media/captions/demo.vtt";
const image = readFileSync("public/assets/images/temp-youtube-logo.webp");
const video = execFileSync("ffmpeg", [
  "-loglevel",
  "error",
  "-f",
  "lavfi",
  "-i",
  "testsrc2=size=160x90:rate=10",
  "-t",
  "12",
  "-c:v",
  "libvpx",
  "-threads",
  "1",
  "-f",
  "webm",
  "pipe:1",
]);
const token = "x." + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 600 })).toString("base64url") + ".x";
const event = {
  id: 11,
  title: "Demo",
  slug: "demo",
  description: "Sample session",
  presenters: [],
  tags: [],
  event_time: "2026-01-01T12:00:00Z",
  video_duration: 12,
  video_file: "/media/videos/demo.mp4",
  thumbnail,
};
const asset = "/api/v1/events/videoasset/demo/";

function stream(req: IncomingMessage, res: ServerResponse) {
  const etag = JSON.stringify("fixture");
  if (req.headers["if-match"] && req.headers["if-match"] !== etag) {
    return res.writeHead(412).end("Upstream precondition failure");
  }
  res.setHeader("etag", etag);
  res.setHeader("content-type", "video/webm");
  res.setHeader("accept-ranges", "bytes");
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
  if (range && (!req.headers["if-range"] || req.headers["if-range"] === etag)) {
    const start = Number(range[1]);
    const end = Math.min(Number(range[2] || video.length - 1), video.length - 1);
    if (start > end) return res.writeHead(416).end();
    res.setHeader("content-range", `bytes ${start}-${end}/${video.length}`);
    return res.writeHead(206, { "content-length": end - start + 1 }).end(video.subarray(start, end + 1));
  }
  return res.writeHead(200, { "content-length": video.length }).end(video);
}

function upstream(req: IncomingMessage, res: ServerResponse) {
  const path = req.url?.split("?")[0];
  const json = (data: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(data));
  if (path === "/api/v1/users/login") {
    return json({ access: token, user_info: { first_name: "Test", last_name: "User", full_name: "Test User", avatar: null } });
  }
  if (req.headers.authorization !== "Bearer " + token) return res.writeHead(401).end();
  if (path === asset + "stream/") return stream(req, res);
  if (path === asset + "playback/") return json({ event_id: 11, video_id: 22, media_version: 1, duration_s: 12 });
  if (path === asset)
    return json({ event, thumbnail, captions_file: captions, video_file: event.video_file, video_type: "video/webm" });
  if (path === "/api/v1/events/all/") return json({ count: 1, results: [event], next: null, previous: null });
  if (path === "/api/v1/events/recommendations/demo/") return json({ count: 0, results: [], next: null, previous: null });
  return json([]);
}

function certificate() {
  const dir = mkdtempSync(join(tmpdir(), "media-test-"));
  try {
    const key = join(dir, "key.pem");
    const cert = join(dir, "cert.pem");
    execFileSync(
      "openssl",
      ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-subj", "/CN=portal.test", "-days", "1", "-keyout", key, "-out", cert],
      { stdio: "ignore" }
    );
    return { key: readFileSync(key), cert: readFileSync(cert) };
  } finally {
    rmSync(dir, { recursive: true });
  }
}

const app = next({ dev: false, hostname: host, port: 4443 });
await app.prepare();
const handle = app.getRequestHandler();
createServer(upstream).listen(48001, host);
createSecureServer(certificate(), (req, res) => {
  if (req.url === thumbnail) return res.writeHead(200, { "content-type": "image/webp" }).end(image);
  if (req.url === captions) {
    return res.writeHead(200, { "content-type": "text/vtt" }).end("WEBVTT\n\n00:00.000 --> 00:11.900\nSample cue\n");
  }
  if (req.url?.startsWith("/media/")) return res.writeHead(404).end();
  return handle(req, res);
}).listen(4443, host);
