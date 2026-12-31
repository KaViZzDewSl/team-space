// Tiny static server for previewing the renderer in a normal browser.
// node tools/serve.js [port]   → serves desktop-client/ (open /tools/preview.html)
const http = require("http"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, ".."), port = +process.argv[2] || 5197;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".json": "application/json", ".ico": "image/x-icon", ".mp3": "audio/mpeg", ".wav": "audio/wav" };
http.createServer((req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]).replace(/^\/+/, "") || "tools/preview.html";
  const file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root) || /node_modules|config\.json/.test(rel)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end("not found"); }
    // ?mock on a renderer page → swap Electron + Supabase for tools/mock.js (sample data)
    if (/\.html$/.test(file) && /[?&]mock/.test(req.url)) {
      const html = buf.toString("utf8")
        .replace(/<script src="vendor\/supabase\.js"><\/script>/, "")
        .replace(/<body([^>]*)>/, '<body$1><script src="/tools/mock.js"></script>');
      res.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" });
      return res.end(html);
    }
    res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(buf);
  });
}).listen(port, "127.0.0.1", () => console.log("serving " + root + " on http://127.0.0.1:" + port));
