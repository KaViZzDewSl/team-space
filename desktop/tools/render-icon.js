// Renders the app mark (renderer/logo.js → TSMark) to PNG + a multi-size .ico.
//   node_modules\.bin\electron tools/render-icon.js
const { app, BrowserWindow } = require("electron");
const fs = require("fs"), path = require("path");
const out = path.join(__dirname, "..", "assets");
const SIZES = [16, 24, 32, 48, 64, 128, 256, 512];
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const pngs = {};
  const w = new BrowserWindow({ width: 600, height: 600, show: false, frame: false, transparent: true, useContentSize: true, webPreferences: { offscreen: true } });
  for (const n of SIZES) {
    await w.loadFile(path.join(__dirname, "icon.html"), { query: { render: String(n) } }).catch(() => {});
    await new Promise((r) => setTimeout(r, 300));
    const img = await w.webContents.capturePage({ x: 0, y: 0, width: n, height: n });
    const sz = img.getSize();
    pngs[n] = (sz.width === n ? img : img.resize({ width: n, height: n, quality: "best" })).toPNG();
  }
  w.destroy();
  fs.writeFileSync(path.join(out, "icon-512.png"), pngs[512]);
  fs.writeFileSync(path.join(out, "icon-256.png"), pngs[256]);
  fs.writeFileSync(path.join(out, "logo-128.png"), pngs[128]);
  fs.writeFileSync(path.join(out, "logo.png"), pngs[512]);
  // ICO with PNG-compressed entries (Windows Vista+)
  const list = [16, 24, 32, 48, 64, 128, 256];
  const head = Buffer.alloc(6 + 16 * list.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(list.length, 4);
  let offset = head.length; const bodies = [];
  list.forEach((n, i) => {
    const b = pngs[n], e = 6 + i * 16;
    head.writeUInt8(n >= 256 ? 0 : n, e); head.writeUInt8(n >= 256 ? 0 : n, e + 1);
    head.writeUInt8(0, e + 2); head.writeUInt8(0, e + 3);
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(b.length, e + 8); head.writeUInt32LE(offset, e + 12);
    offset += b.length; bodies.push(b);
  });
  fs.writeFileSync(path.join(out, "icon.ico"), Buffer.concat([head, ...bodies]));
  console.log("wrote icon-512/256, logo-128, logo.png, icon.ico");
  app.quit();
});
