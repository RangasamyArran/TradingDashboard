/**
 * proxy.js — serves the frontend AND proxies Kite API
 * Run locally:  node proxy.js
 * Railway:      automatically runs via "start" script in package.json
 */

const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const KITE_HOST = "api.kite.trade";

const MIME = {
  ".html": "text/html",
  ".css":  "text/css",
  ".js":   "application/javascript",
  ".json": "application/json",
  ".ico":  "image/x-icon",
};

const server = http.createServer((req, res) => {
  // ── CORS headers (needed for Kite proxy calls) ─────────────────────────────
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "x-api-key, x-access-token, content-type");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  // ── Kite API proxy ─────────────────────────────────────────────────────────
  if (req.url.startsWith("/kite/")) {
    const apiKey     = req.headers["x-api-key"] || "";
    const accessToken = req.headers["x-access-token"] || "";

    if (!apiKey || !accessToken) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Missing x-api-key or x-access-token header" }));
      return;
    }

    const kitePath = req.url.replace(/^\/kite/, "");
    const options = {
      hostname: KITE_HOST,
      path:     kitePath,
      method:   "GET",
      headers: {
        "X-Kite-Version": "3",
        "Authorization":  `token ${apiKey}:${accessToken}`,
      },
    };

    console.log(`[proxy] → GET https://${KITE_HOST}${kitePath}`);

    const proxyReq = https.request(options, (proxyRes) => {
      res.writeHead(proxyRes.statusCode, {
        "Content-Type": proxyRes.headers["content-type"] || "application/json",
        "Access-Control-Allow-Origin": "*",
      });
      proxyRes.pipe(res, { end: true });
    });

    proxyReq.on("error", (err) => {
      console.error("[proxy] error:", err.message);
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Proxy error: " + err.message }));
    });

    proxyReq.end();
    return;
  }

  // ── Static file server ─────────────────────────────────────────────────────
  let filePath = req.url === "/" ? "/index.html" : req.url;
  // Strip query strings
  filePath = filePath.split("?")[0];
  const absPath = path.join(__dirname, filePath);
  const ext = path.extname(absPath).toLowerCase();

  if (!MIME[ext] && ext !== "") {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(absPath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("404 Not Found");
      return;
    }
    res.writeHead(200, { "Content-Type": MIME[ext] || "text/plain" });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`\n✅  Server running on port ${PORT}`);
  console.log(`    Local: http://localhost:${PORT}\n`);
});
