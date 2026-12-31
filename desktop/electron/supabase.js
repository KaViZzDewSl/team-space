// Supabase client for the desktop app (uses the public anon key — safe to ship).
// Windows 7/8 build runs on Electron 22 (Node 16): newer supabase-js needs Node 18+,
// so that build uses the older, Node-16-compatible copy ("supabase-legacy").
const nodeMajor = parseInt(process.versions.node, 10);
let createClient;
try { ({ createClient } = require(nodeMajor < 18 ? "supabase-legacy" : "@supabase/supabase-js")); }
catch { ({ createClient } = require("@supabase/supabase-js")); }
// Electron's built-in Node has no global WebSocket, which supabase-js needs. Give it the "ws" package.
const WebSocket = require("ws");
const fs = require("fs");
const path = require("path");

function loadConfig() {
  // config.json sits next to app root in dev, and is packed into resources in prod.
  const candidates = [
    path.join(__dirname, "..", "config.json"),
    path.join(process.resourcesPath || "", "config.json"),
  ];
  for (const c of candidates) {
    try { return JSON.parse(fs.readFileSync(c, "utf8")); } catch {}
  }
  return {};
}

const config = loadConfig();

const supabase = createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY, {
  auth: { persistSession: false }, // we persist manually via store.js
  realtime: { transport: WebSocket },
});

module.exports = { supabase, config };
