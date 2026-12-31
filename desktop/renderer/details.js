// ============================================================
// Team Space v4 — profile card (right side of a chat)
//   DM: the person, their status, call / share / profile / email
//   Channel: topic and who's online
//   Sections: Media / Files / Links tabs · Information (open state is remembered)
// Loaded after chat.js: it wraps a few functions so the card follows the chat.
// ============================================================
const DT = { open: ls.get("detailsOpen", true), acc: ls.get("detailsAcc5", { shared: true, info: true, online: true }), tab: "media", sig: "" };

function detailsKey() { return ["channel", "dm"].includes(S.view.type) ? keyOf(S.view) : null; }
const detailsFits = () => innerWidth > 1240;

/** Photos, files and links in a conversation, newest first. */
function sharedIn(key) {
  const media = [], files = [], links = [];
  const list = S.cache.get(key) || [];
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i];
    if (m.pending) continue;
    let imgIdx = 0;
    for (const a of m.attachments || []) {
      if (a.sticker || a.poll) continue;
      if (a.img) media.push({ a, m, i: imgIdx++ }); else files.push({ a, m });
    }
    for (const u of String(m.content || "").match(/https?:\/\/[^\s<>()]+/g) || []) links.push({ u, m });
  }
  return { media, files, links };
}
function linkParts(u) {
  try { const x = new URL(u); return { host: x.hostname.replace(/^www\./, ""), path: (x.pathname + x.search).replace(/\/$/, "") || "/" }; }
  catch { return { host: u, path: "" }; }
}

function accHtml(id, title, count, inner) {
  const open = !!DT.acc[id];
  return `<section class="acc ${open ? "open" : ""}" data-acc="${id}">
    <button type="button" class="acc-h" aria-expanded="${open}"><span class="grow">${esc(title)}${count != null ? ` <b>${count}</b>` : ""}</span><span class="acc-chev">${I("chevDown", 18)}</span></button>
    <div class="acc-b"><div class="acc-in">${inner}</div></div></section>`;
}

function renderDetails(force) {
  const el = $("#details");
  const key = detailsKey();
  if (DT.key !== key) { DT.key = key; DT.tab = "media"; }
  const show = !!key && DT.open && detailsFits();
  el.classList.toggle("hidden", !show);
  syncInfoButton();
  if (!show) { DT.sig = ""; return; }

  const v = S.view;
  const { media, files, links } = sharedIn(key);
  const st = v.type === "dm" ? statusOf(v.id) : null;
  const online = v.type === "channel" ? [...S.profiles.values()].filter((p) => p.is_active !== false && isOnline(p.id)) : [];
  // skip the rebuild when nothing visible changed (presence syncs arrive often)
  const sig = [key, st?.k, st?.label, media.length, files.length, links.length, online.map((p) => p.id + statusOf(p.id).k).join(), S.profiles.get(v.id)?.avatar_url, S.notes.get(v.id)?.now_on, S.presence.get(v.id)?.now].join("|");
  if (!force && sig === DT.sig) return;
  DT.sig = sig;

  let hero = "", info = "", extra = "";
  if (v.type === "dm") {
    const p = S.profiles.get(v.id) || {};
    const now = S.notes.get(v.id)?.now_on || S.presence.get(v.id)?.now;
    hero = `<div class="dt-hero">
      <button type="button" class="who-btn" data-profile="${esc(v.id)}" aria-label="View ${esc(nameOf(v.id))}'s profile">${avatar(v.id, 56, { status: true })}</button>
      <div><h3>${esc(nameOf(v.id))}</h3><small>${esc(p.designation || ROLE_LABEL[roleOf(v.id)] || "")}</small><span class="status-txt ${st.k} ${st.sp || ""}">${esc(st.label)}</span></div></div>
      ${now ? `<div class="dt-now"><span>Working on</span><b>${esc(now)}</b></div>` : ""}`;
    const row = (k, val) => val ? `<div><span>${esc(k)}</span><b title="${esc(val)}">${esc(val)}</b></div>` : "";
    info = `<div class="dt-info">${row("Email", emailOf(v.id))}${row("Phone", p.phone)}${p.supervisor_id ? row("Reports to", nameOf(p.supervisor_id)) : ""}${p.joined_on ? row("Joined", new Date(p.joined_on + "T00:00").toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" })) : ""}</div>`;
  } else {
    const c = chById(v.id) || {};
    hero = `<div class="dt-hero"><div><h3># ${esc(c.name || "")}</h3>${c.topic ? `<small>${esc(c.topic)}</small>` : ""}</div></div>`;
    extra = accHtml("online", "Online now", online.length, online.length
      ? `<div class="dt-people">${online.slice(0, 10).map((p) => `<button type="button" class="dt-person" data-profile="${esc(p.id)}">${avatar(p.id, 28, { status: true })}<span>${esc(nameOf(p.id))}${p.id === S.me.id ? " (You)" : ""}</span></button>`).join("")}</div>`
      : `<div class="dt-empty">Nobody else is online.</div>`);
    info = `<div class="dt-info"><div><span>Team</span><b>${esc(c.category || "—")}</b></div><div><span>Type</span><b>${c.kind === "text" ? "Text channel" : "Voice room"}</b></div></div>`;
  }

  const mediaHtml = media.length
    ? `<div class="dt-media">${media.slice(0, 18).map(({ a, m, i }) => `<button type="button" class="att-img" data-img data-msg="${esc(m.id)}" data-i="${i}" aria-label="Open ${esc(a.name)}"><img data-path="${esc(a.path)}" alt="" decoding="async" draggable="false"></button>`).join("")}</div>`
    : `<div class="dt-empty">No photos yet.</div>`;
  const filesHtml = files.length
    ? files.slice(0, 20).map(({ a, m }) => { const e = extOf(a.name); return `<div class="dt-file"><span class="ext ${extTone(e)}">${esc(e)}</span><span class="cn"><b title="${esc(a.name)}">${esc(a.name)}</b><small>${fmtSize(a.size || 0)} · ${esc(shortWhen(m.created_at))}</small></span><button type="button" class="icon-btn" data-dl="${esc(a.path)}" data-name="${esc(a.name)}" aria-label="Download ${esc(a.name)}" title="Download">${I("download", 16)}</button></div>`; }).join("")
    : `<div class="dt-empty">No files yet. Drop one into the chat to share it.</div>`;
  const linksHtml = links.length
    ? links.slice(0, 20).map(({ u, m }) => { const l = linkParts(u); return `<a class="dt-link" data-href="${esc(u)}" title="${esc(u)}">${I("globe", 16)}<span><b>${esc(l.host)}</b><small>${esc(l.path)} · ${esc(shortWhen(m.created_at))}</small></span></a>`; }).join("")
    : `<div class="dt-empty">Links posted in the chat collect here.</div>`;

  const tabs = [["media", "Media", media.length, mediaHtml], ["files", "Files", files.length, filesHtml], ["links", "Links", links.length, linksHtml]];
  el.innerHTML = `<div class="dt-top"><h2>Details</h2><button type="button" class="icon-btn" data-dclose aria-label="Close details" title="Close details">${I("close", 16)}</button></div>
    <div class="dt-scroll">${hero}${extra}
      ${accHtml("shared", "Media, files and links", null, `<div class="dt-tabs" role="tablist">${tabs.map(([k, l, n]) => `<button type="button" role="tab" data-dtab="${k}" aria-selected="${DT.tab === k}" class="${DT.tab === k ? "on" : ""}">${l}${n ? ` ${n}` : ""}</button>`).join("")}</div>
        ${tabs.map(([k, , , h]) => `<div data-dpanel="${k}" role="tabpanel" ${DT.tab === k ? "" : "hidden"}>${h}</div>`).join("")}`)}
      ${accHtml("info", "Information", null, info)}
      ${(S.cache.get(key) || []).length >= 100 ? `<p class="dt-note">From the messages loaded so far.</p>` : ""}
    </div>`;
  hydrateAttachments(el, false);
}

function syncInfoButton() {
  const b = $("#chatActions [data-info]");
  if (!b) return;
  const on = DT.open && detailsFits();
  b.classList.toggle("on", on);
  b.setAttribute("aria-pressed", on);
}

$("#details").addEventListener("click", (e) => {
  if (e.target.closest("[data-dclose]")) { DT.open = false; ls.set("detailsOpen", false); return renderDetails(); }
  const h = e.target.closest(".acc-h");
  if (h) {
    const acc = h.closest(".acc"), id = acc.dataset.acc, open = !acc.classList.contains("open");
    DT.acc[id] = open; ls.set("detailsAcc5", DT.acc);
    h.setAttribute("aria-expanded", open);
    if (window.springAccordion) springAccordion(acc, open); else acc.classList.toggle("open", open);
    return;
  }
  const tb = e.target.closest("[data-dtab]");
  if (tb) {
    DT.tab = tb.dataset.dtab;
    $$("#details [data-dtab]").forEach((x) => { const on = x === tb; x.classList.toggle("on", on); x.setAttribute("aria-selected", on); });
    $$("#details [data-dpanel]").forEach((x) => { x.hidden = x.dataset.dpanel !== DT.tab; });
    return;
  }
  const a = e.target.closest("[data-dt]");
  if (a && S.view.type === "dm") {
    const uid = S.view.id, k = a.dataset.dt;
    if (k === "call") return startCall(uid);
    if (k === "share") return startCall(uid, { share: true });
    if (k === "profile") return openProfile(uid);
    if (k === "mail") return emailMenu(a, emailOf(uid));
  }
  onMsgsClick(e); // photos, downloads, links, profiles: same handling as the message list
});

// ---- follow the chat ----
const _renderChatHeader = renderChatHeader;
renderChatHeader = function () {
  _renderChatHeader();
  if (!["channel", "dm"].includes(S.view.type) || !detailsFits()) return;
  const box = $("#chatActions");
  box.insertAdjacentHTML("beforeend", `<button class="icon-btn" type="button" data-info aria-label="Show details" title="Details">${I("panel", 18)}</button>`);
  box.querySelector("[data-info]").addEventListener("click", () => { DT.open = !DT.open; ls.set("detailsOpen", DT.open); renderDetails(true); });
  syncInfoButton();
  renderDetails();
};
const _renderMessagesDT = renderMessages;
renderMessages = function (box, key, opt) {
  _renderMessagesDT(box, key, opt);
  if (box.id === "msgs" && key === detailsKey()) renderDetails();
};
const _setViewDT = setView;
setView = function (v, opt) { DT.sig = ""; _setViewDT(v, opt); renderDetails(); };
let dtResize = 0;
addEventListener("resize", () => { cancelAnimationFrame(dtResize); dtResize = requestAnimationFrame(() => { renderChatHeader(); renderDetails(true); }); });
