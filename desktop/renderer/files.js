// ============================================================
// Team Space — files and photos in chat
//   · up to 5 photos and 10 items per message, 50 MB per file
//   · photos are shrunk to ≤2560 px WebP before upload (fast on slow PCs and networks)
//   · stored in the private "chat-files" bucket; shown through short-lived signed links
// ============================================================
const MAX_FILE = 50 * 1024 * 1024;
const MAX_PHOTOS = 5;
const MAX_ITEMS = 10;
const IMG_RE = /^image\/(png|jpe?g|webp|gif|bmp)$/i;
const TRAYS = new Map();

const fmtSize = (b) => b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(b < 10485760 ? 1 : 0)} MB`;
const extOf = (n) => (String(n).match(/\.([a-z0-9]{1,5})$/i) || [])[1]?.toUpperCase() || "FILE";
function extTone(ext) {
  if (/^PDF$/.test(ext)) return "t-red";
  if (/^(DOCX?|RTF|TXT|ODT)$/.test(ext)) return "t-blue";
  if (/^(XLSX?|CSV|ODS)$/.test(ext)) return "t-green";
  if (/^(PPTX?|KEY|ODP)$/.test(ext)) return "t-amber";
  if (/^(MP4|MOV|AVI|MKV|WEBM)$/.test(ext)) return "t-violet";
  if (/^(PSD|AI|FIG|XD|SVG|INDD|CDR)$/.test(ext)) return "t-violet";
  return "t-grey";
}
function msgPreview(m) {
  if (m.content) return m.content;
  const a = m.attachments || [];
  if (a.some((x) => x.poll)) return "Poll";
  if (a.length && a.every((x) => x.sticker)) return "Sent a sticker";
  const ph = a.filter((x) => x.img).length, f = a.length - ph;
  if (ph && !f) return ph === 1 ? "Sent a photo" : `Sent ${ph} photos`;
  if (f && !ph) return f === 1 ? `Sent ${a[0].name}` : `Sent ${f} files`;
  return `Sent ${a.length} attachments`;
}

// ---------- composer tray ----------
function setupAttach(ta, trayEl, btn, input, dropZone) {
  const tray = { el: trayEl, items: [], busy: false, ta, status: "" };
  TRAYS.set(ta, tray);
  btn.addEventListener("click", () => input.click());
  input.addEventListener("change", () => { addFiles(tray, [...input.files]); input.value = ""; });
  ta.addEventListener("paste", (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) { e.preventDefault(); addFiles(tray, files); }
  });
  let depth = 0;
  dropZone.addEventListener("dragenter", (e) => { if (e.dataTransfer?.types?.includes("Files")) { depth++; dropZone.classList.add("dropping"); } });
  dropZone.addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; dropZone.classList.remove("dropping"); } });
  dropZone.addEventListener("dragover", (e) => { if (e.dataTransfer?.types?.includes("Files")) e.preventDefault(); });
  dropZone.addEventListener("drop", (e) => {
    e.preventDefault(); depth = 0; dropZone.classList.remove("dropping");
    addFiles(tray, [...(e.dataTransfer?.files || [])]);
    ta.focus();
  });
}
const trayFor = (ta) => TRAYS.get(ta) || null;

function addFiles(tray, files) {
  if (tray.busy) return;
  const skipped = [];
  for (const f of files) {
    if (!f.size) continue;
    if (f.size > MAX_FILE) { skipped.push(`${f.name} is larger than 50 MB`); continue; }
    if (tray.items.length >= MAX_ITEMS) { skipped.push(`You can send up to ${MAX_ITEMS} files at once`); break; }
    const img = IMG_RE.test(f.type);
    if (img && tray.items.filter((x) => x.img).length >= MAX_PHOTOS) { skipped.push(`Up to ${MAX_PHOTOS} photos per message`); continue; }
    tray.items.push({ id: Math.random().toString(36).slice(2), file: f, img, url: img ? URL.createObjectURL(f) : null });
  }
  if (skipped.length) toast([...new Set(skipped)].join(" · "), { error: true, ms: 4500 });
  renderTray(tray);
  tray.ta.focus();
}
function renderTray(tray) {
  const el = tray.el;
  el.classList.toggle("hidden", !tray.items.length);
  tray.ta.closest(".composer").querySelector(".send:not(.att)")?.classList.toggle("ready", !!tray.items.length || !!tray.ta.value.trim());
  el.innerHTML = tray.items.map((it) => it.img
    ? `<div class="chip img" data-id="${it.id}"><img src="${it.url}" alt="${esc(it.file.name)}" width="56" height="56">${tray.busy ? "" : `<button type="button" class="x" aria-label="Remove ${esc(it.file.name)}">${I("close", 12)}</button>`}</div>`
    : `<div class="chip file" data-id="${it.id}"><span class="ext ${extTone(extOf(it.file.name))}">${esc(extOf(it.file.name))}</span><span class="cn"><b>${esc(it.file.name)}</b><small>${fmtSize(it.file.size)}</small></span>${tray.busy ? "" : `<button type="button" class="x" aria-label="Remove ${esc(it.file.name)}">${I("close", 12)}</button>`}</div>`
  ).join("") + (tray.busy ? `<div class="tray-status"><span class="spin" aria-hidden="true"></span>${esc(tray.status || "Uploading…")}</div>` : "");
  el.querySelectorAll(".x").forEach((b) => b.addEventListener("click", () => {
    const id = b.closest("[data-id]").dataset.id;
    const it = tray.items.find((x) => x.id === id);
    if (it?.url) URL.revokeObjectURL(it.url);
    tray.items = tray.items.filter((x) => x.id !== id);
    renderTray(tray);
  }));
}
function clearTray(tray) {
  tray.items.forEach((it) => it.url && URL.revokeObjectURL(it.url));
  tray.items = []; tray.busy = false; renderTray(tray);
}

async function shrinkImage(file) {
  if (/gif/i.test(file.type)) return { blob: file, type: file.type, name: file.name };
  try {
    const bmp = await createImageBitmap(file);
    const max = 2560, scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 1.5 * 1048576) return { blob: file, type: file.type, name: file.name, w: bmp.width, h: bmp.height };
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.88));
    return { blob, type: "image/webp", name: file.name.replace(/\.[^.]+$/, "") + ".webp", w: c.width, h: c.height };
  } catch { return { blob: file, type: file.type, name: file.name }; }
}
async function uploadAll(tray, target) {
  tray.busy = true;
  const base = target.type === "dm" ? `d/${[S.me.id, target.id].sort().join("_")}` : `c/${target.id}`;
  const out = [];
  try {
    for (let i = 0; i < tray.items.length; i++) {
      const it = tray.items[i];
      tray.status = `Uploading ${i + 1} of ${tray.items.length}…`; renderTray(tray);
      const p = it.img ? await shrinkImage(it.file) : { blob: it.file, type: it.file.type || "application/octet-stream", name: it.file.name };
      const safe = p.name.replace(/[^\w.\-]+/g, "_").slice(-80);
      const path = `${base}/${uuid()}-${safe}`;
      const { error } = await S.sb.storage.from("chat-files").upload(path, p.blob, { contentType: p.type, upsert: false, cacheControl: "31536000" });
      if (error) throw new Error(/bucket/i.test(error.message) ? "Files aren't set up yet — ask your admin to run supabase/v2.3-files.sql." : /exceeded|too large|413/i.test(error.message) ? `${it.file.name} is too large (max 50 MB).` : `Couldn't upload ${it.file.name}: ${error.message}`);
      out.push({ path, name: it.img ? p.name : it.file.name, size: p.blob.size, type: p.type, img: !!it.img, w: p.w || null, h: p.h || null });
    }
    return out;
  } catch (e) {
    tray.busy = false; renderTray(tray);
    // remove what already went up so nothing is left orphaned
    if (out.length) S.sb.storage.from("chat-files").remove(out.map((x) => x.path)).catch(() => {});
    throw e;
  }
}

// ---------- in messages ----------
function attachmentsHtml(m) {
  const a = Array.isArray(m.attachments) ? m.attachments : [];
  if (!a.length || a[0].poll) return "";
  if (a[0].sticker) {
    const src = TSStickers.srcFor(a[0]);
    return src ? `<div class="sticker-msg"><img src="${esc(src)}" alt="${esc(a[0].name || "Sticker")}" width="140" height="140" decoding="async" draggable="false"></div>` : "";
  }
  const imgs = a.filter((x) => x.img), files = a.filter((x) => !x.img);
  let h = "";
  if (imgs.length) {
    const one = imgs.length === 1 && imgs[0].w && imgs[0].h;
    h += `<div class="att-grid n${Math.min(imgs.length, 5)}">${imgs.map((x, i) => `<button type="button" class="att-img" data-img data-msg="${esc(m.id)}" data-i="${i}" aria-label="Open ${esc(x.name)}" ${one ? `style="aspect-ratio:${x.w}/${x.h}"` : ""}><img data-path="${esc(x.path)}" alt="${esc(x.name)}" decoding="async" ${x.w ? `width="${x.w}" height="${x.h}"` : ""}></button>`).join("")}</div>`;
  }
  h += files.map((x) => { const e = extOf(x.name); return `<div class="att-file"><span class="ext ${extTone(e)}">${esc(e)}</span><span class="cn"><b title="${esc(x.name)}">${esc(x.name)}</b><small>${fmtSize(x.size || 0)}</small></span><button type="button" class="icon-btn" data-dl="${esc(x.path)}" data-name="${esc(x.name)}" aria-label="Download ${esc(x.name)}" title="Download">${I("download", 16)}</button></div>`; }).join("");
  return `<div class="atts">${h}</div>`;
}

const signed = new Map(); // path -> { url, exp }
async function signedUrls(paths) {
  const now = Date.now();
  const need = [...new Set(paths)].filter((p) => !(signed.get(p)?.exp > now + 60000));
  if (need.length && S.sb) {
    const { data } = await S.sb.storage.from("chat-files").createSignedUrls(need, 3600);
    (data || []).forEach((d) => { if (d.signedUrl) signed.set(d.path, { url: d.signedUrl, exp: now + 3500 * 1000 }); });
  }
  return paths.map((p) => signed.get(p)?.url || null);
}
async function hydrateAttachments(box, stick) {
  const imgs = [...box.querySelectorAll("img[data-path]:not([src])")];
  if (!imgs.length) return;
  const urls = await signedUrls(imgs.map((i) => i.dataset.path));
  imgs.forEach((img, i) => {
    if (!urls[i]) { img.closest(".att-img")?.classList.add("broken"); return; }
    if (stick) img.addEventListener("load", () => { box.scrollTop = box.scrollHeight; }, { once: true });
    img.src = urls[i];
  });
}
async function downloadAttachment(path, name) {
  const { data, error } = await S.sb.storage.from("chat-files").createSignedUrl(path, 300, { download: name || true });
  if (error || !data?.signedUrl) return toast("Couldn't download that file.", { error: true });
  if (dg.downloadFile) dg.downloadFile(data.signedUrl); else window.open(data.signedUrl);
}

// ---------- photo viewer ----------
function findMsg(id) { for (const list of S.cache.values()) { const m = list.find((x) => String(x.id) === String(id)); if (m) return m; } return null; }
function openLightbox(btn) {
  const m = findMsg(btn.dataset.msg); if (!m) return;
  const imgs = (m.attachments || []).filter((x) => x.img);
  let i = +btn.dataset.i;
  const lb = document.createElement("div");
  lb.className = "lightbox"; lb.setAttribute("role", "dialog"); lb.setAttribute("aria-modal", "true");
  const paint = async () => {
    const x = imgs[i];
    lb.innerHTML = `<div class="lb-bar"><div class="lb-who">${avatar(m.user_id, 28)}<div><b>${esc(nameOf(m.user_id))}</b><small>${esc(x.name)} · ${fmtSize(x.size || 0)}${imgs.length > 1 ? ` · ${i + 1} of ${imgs.length}` : ""}</small></div></div>
      <button type="button" class="lb-btn" data-lbdl aria-label="Download">${I("download", 18)}</button><button type="button" class="lb-btn" data-lbx aria-label="Close">${I("close", 18)}</button></div>
      <div class="lb-stage">${imgs.length > 1 ? `<button type="button" class="lb-nav prev" aria-label="Previous photo">${I("chevLeft", 22)}</button>` : ""}<img alt="${esc(x.name)}">${imgs.length > 1 ? `<button type="button" class="lb-nav next" aria-label="Next photo">${I("fwd", 22)}</button>` : ""}</div>`;
    const [u] = await signedUrls([x.path]);
    const im = lb.querySelector(".lb-stage img"); if (im && u) im.src = u;
    lb.querySelector("[data-lbx]").onclick = close;
    lb.querySelector("[data-lbdl]").onclick = () => downloadAttachment(x.path, x.name);
    lb.querySelector(".prev")?.addEventListener("click", () => { i = (i - 1 + imgs.length) % imgs.length; paint(); });
    lb.querySelector(".next")?.addEventListener("click", () => { i = (i + 1) % imgs.length; paint(); });
  };
  const key = (e) => {
    if (e.key === "Escape") { e.stopPropagation(); close(); }
    else if (e.key === "ArrowLeft" && imgs.length > 1) { i = (i - 1 + imgs.length) % imgs.length; paint(); }
    else if (e.key === "ArrowRight" && imgs.length > 1) { i = (i + 1) % imgs.length; paint(); }
  };
  function close() { document.removeEventListener("keydown", key, true); lb.remove(); }
  lb.addEventListener("click", (e) => { if (e.target === lb || e.target.classList.contains("lb-stage")) close(); });
  document.addEventListener("keydown", key, true);
  document.body.appendChild(lb);
  paint();
}

// ---------- wire both composers ----------
setupAttach($("#composer"), $("#tray"), $("#attachBtn"), $("#fileIn"), $("#v-chat"));
setupAttach($("#mcomposer"), $("#mtray"), $("#mattach"), $("#mfileIn"), $("#msChat"));
