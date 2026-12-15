// Flamingo on your own PC: one address for the whole app.
//
//   /eve/… and /.well-known/workflow/…  → the eve server (`eve start`, port 3000)
//   everything else                      → the built web app in dist/
//
// Same caching as the old Vercel setup: hashed assets and voice clips are cached for a year,
// sw.js never. Unknown paths that aren't files get index.html (one-page app).
//
//   node scripts/serve.mjs            (PORT=8080, EVE_PORT=3000 by default)
import { createReadStream, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
const port = Number(process.env.PORT ?? 8080);
const evePort = Number(process.env.EVE_PORT ?? 3000);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

function cacheFor(urlPath) {
  if (urlPath === "/sw.js" || urlPath.endsWith(".html") || urlPath === "/") return "no-cache";
  if (urlPath.startsWith("/assets/") || urlPath.startsWith("/voice/")) return "public, max-age=31536000, immutable";
  return "public, max-age=3600";
}

function toEve(req, res) {
  const upstream = http.request(
    { host: "127.0.0.1", port: evePort, method: req.method, path: req.url, headers: { ...req.headers, host: `127.0.0.1:${evePort}` } },
    (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res); // streams (voice, chat) go through as they come
    },
  );
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(503, { "content-type": "text/plain; charset=utf-8" });
    res.end("Flamingo se está despertando. Inténtalo en unos segundos.");
  });
  req.pipe(upstream);
}

function file(urlPath, res, method) {
  let rel = decodeURIComponent(urlPath.split("?")[0]);
  let full = path.join(root, rel);
  if (!full.startsWith(root)) return res.writeHead(403).end();
  let stat;
  try {
    stat = statSync(full);
    if (stat.isDirectory()) throw new Error("dir");
  } catch {
    rel = "/index.html";
    full = path.join(root, rel);
    stat = statSync(full);
  }
  res.writeHead(200, {
    "content-type": TYPES[path.extname(full)] ?? "application/octet-stream",
    "content-length": stat.size,
    "cache-control": cacheFor(rel),
  });
  if (method === "HEAD") return res.end();
  createReadStream(full).pipe(res);
}

http
  .createServer((req, res) => {
    const url = req.url ?? "/";
    if (url.startsWith("/eve/") || url.startsWith("/.well-known/workflow/")) return toEve(req, res);
    if (req.method !== "GET" && req.method !== "HEAD") return res.writeHead(405).end();
    file(url, res, req.method);
  })
  .listen(port, () => console.log(`Flamingo: http://localhost:${port}  (eve on ${evePort})`));
