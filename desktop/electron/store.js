// Tiny JSON store in the user's appData folder: saved login, added programs, window size, preferences.
// Written to a second file first and then swapped in, so a power cut can't leave half a file.
const { app } = require("electron");
const fs = require("fs");
const path = require("path");

const file = path.join(app.getPath("userData"), "ts-store.json");
let data = null;

function read() {
  if (data) return data;
  for (const f of [file, file + ".tmp"]) {
    try { return (data = JSON.parse(fs.readFileSync(f, "utf8")) || {}); } catch {}
  }
  return (data = { session: null, localApps: [] });
}
function write() {
  const text = JSON.stringify(data, null, 2);
  try { fs.writeFileSync(file + ".tmp", text); fs.renameSync(file + ".tmp", file); }
  catch { try { fs.writeFileSync(file, text); } catch (e) { console.error(e); } }   // antivirus holding the file
}

module.exports = {
  get: (k) => read()[k],
  set: (k, v) => { read()[k] = v; write(); },
  all: read,
};
