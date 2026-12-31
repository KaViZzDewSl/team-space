// ============================================================
// Emoji + sticker picker for the composers
// ============================================================
(function () {
  // [emoji, search words] — a compact, work-friendly set
  const CATS = [
    ["Smileys", "😀 grin|😃 smile|😄 happy|😁 beam|😆 laugh|😅 sweat|🤣 rofl|😂 joy tears|🙂 slight|🙃 upside|😉 wink|😊 blush|😇 angel|🥰 love|😍 heart eyes|🤩 star|😘 kiss|😋 yum|😛 tongue|😜 wink tongue|🤪 crazy|🤗 hug|🤭 oops|🤫 shh|🤔 think|🤐 zip|🤨 eyebrow|😐 neutral|😑 blank|😶 silent|😏 smirk|😒 unamused|🙄 eyeroll|😬 grimace|😌 relieved|😔 pensive|😪 sleepy|🤤 drool|😴 sleep|😷 mask|🤒 sick|🤕 hurt|🥵 hot|🥶 cold|🥴 woozy|😵 dizzy|🤯 mind blown|🤠 cowboy|🥳 party|😎 cool|🤓 nerd|🧐 monocle|😕 confused|😟 worried|🙁 frown|😮 wow|😯 hushed|😲 astonished|😳 flushed|🥺 pleading|😦 frowning|😧 anguished|😨 fearful|😰 anxious|😥 sad relieved|😢 cry|😭 sob|😱 scream|😖 confounded|😣 persevere|😞 disappointed|😓 downcast|😩 weary|😫 tired|🥱 yawn|😤 triumph|😡 angry|😠 mad|🤬 swear|😈 devil|💀 skull|💩 poop|🤡 clown|👻 ghost|👽 alien|🤖 robot|😺 cat"],
    ["Gestures", "👍 thumbs up yes|👎 thumbs down no|👌 ok|🤌 pinched|✌️ peace|🤞 fingers crossed|🤟 love you|🤘 rock|🤙 call me|👈 left|👉 right|👆 up|👇 down|☝️ point|👋 wave hi bye|🤚 raised back|🖐️ hand|✋ stop high five|🖖 vulcan|👏 clap|🙌 raise hands|👐 open hands|🤲 palms|🤝 handshake deal|🙏 pray thanks please|✍️ write|💪 strong|🦾 arm|👀 eyes look|🧠 brain|🗣️ speak|👤 person|👥 people team|🫡 salute|🫶 heart hands"],
    ["Hearts", "❤️ red heart love|🧡 orange heart|💛 yellow heart|💚 green heart|💙 blue heart|💜 purple heart|🖤 black heart|🤍 white heart|🤎 brown heart|💔 broken heart|❣️ heart exclamation|💕 two hearts|💞 revolving|💓 beating|💗 growing|💖 sparkling|💘 arrow|💝 ribbon|💯 hundred|💢 anger|💥 boom|💫 dizzy|💦 sweat|💨 dash|🔥 fire lit|✨ sparkles|⭐ star|🌟 glowing star|⚡ zap|🎉 tada party|🎊 confetti|🎈 balloon|🎁 gift|🏆 trophy|🥇 gold|🎯 target goal"],
    ["Work", "💼 briefcase work|📁 folder|📂 open folder|🗂️ dividers|📅 calendar|📆 date|🗓️ schedule|📇 card|📈 chart up growth|📉 chart down|📊 bar chart|📋 clipboard|📌 pin|📍 location|📎 paperclip|🖇️ clips|📏 ruler|✂️ scissors|🗃️ box|🗄️ cabinet|🗑️ trash|🔒 lock|🔓 unlock|🔑 key|🔨 hammer|🛠️ tools|⚙️ gear settings|🧰 toolbox|💡 idea bulb|🔦 torch|📝 memo note|✏️ pencil|🖊️ pen|🖌️ brush|🖍️ crayon|📷 camera photo|📸 flash|🎥 video|🎬 clapper|📹 recording|🎙️ mic|🎧 headphones|📞 phone call|📱 mobile|💻 laptop|🖥️ desktop|⌨️ keyboard|🖱️ mouse|🖨️ printer|💾 save|📧 email|📨 incoming|📩 envelope arrow|📤 outbox|📥 inbox|📦 package|📢 announce loud|📣 megaphone|🔔 bell|🔕 mute|⏰ alarm|⏱️ stopwatch|⏳ hourglass|⌛ time|💰 money|💵 cash|💳 card|🧾 receipt|🏷️ tag"],
    ["Food", "☕ coffee tea|🍵 tea|🧋 boba|🥤 drink|🍹 cocktail|🍺 beer|🥂 cheers|🍰 cake|🎂 birthday|🧁 cupcake|🍩 donut|🍪 cookie|🍫 chocolate|🍬 candy|🍕 pizza|🍔 burger|🍟 fries|🌭 hotdog|🥪 sandwich|🌮 taco|🍜 noodles|🍛 curry rice|🍚 rice|🍲 stew|🥗 salad|🍳 egg|🥐 croissant|🍞 bread|🧀 cheese|🍗 chicken|🍤 prawn|🍣 sushi|🥟 dumpling|🍎 apple|🍌 banana|🥭 mango|🍍 pineapple|🥥 coconut|🍉 watermelon|🍇 grapes|🍓 strawberry|🍊 orange|🌶️ chili|🥑 avocado"],
    ["Nature", "☀️ sun|🌤️ sunny|⛅ cloud sun|🌧️ rain|⛈️ storm|🌈 rainbow|❄️ snow|🌙 moon night|🌍 earth world|🌊 wave sea|🌴 palm|🌳 tree|🌵 cactus|🌸 blossom|🌹 rose|🌻 sunflower|🌼 flower|🍀 luck|🍁 leaf|🐶 dog|🐱 cat|🐭 mouse|🐰 rabbit|🦊 fox|🐻 bear|🐼 panda|🐨 koala|🐯 tiger|🦁 lion|🐮 cow|🐷 pig|🐸 frog|🐵 monkey|🐔 chicken|🐧 penguin|🐦 bird|🦋 butterfly|🐝 bee|🐢 turtle|🐍 snake|🐘 elephant|🦄 unicorn|🐳 whale|🐬 dolphin|🐟 fish"],
    ["Travel", "🚗 car|🚕 taxi|🚌 bus|🚲 bike|🛵 scooter|🏍️ motorbike|🚆 train|✈️ plane flight|🚀 rocket launch|🛫 departure|🏠 home house|🏢 office building|🏬 mall|🏥 hospital|🏫 school|🏖️ beach|🏝️ island|⛰️ mountain|🗺️ map|🧭 compass|🚦 traffic|⛽ fuel|🅿️ parking"],
    ["Symbols", "✅ done check yes|☑️ checkbox|✔️ tick|❌ cross no|❎ cross mark|⭕ circle|❗ exclamation|❓ question|❕ white exclamation|❔ white question|‼️ double|⁉️ interrobang|⚠️ warning|🚫 no entry|⛔ stop|🔴 red|🟠 orange|🟡 yellow|🟢 green|🔵 blue|🟣 purple|⚫ black|⚪ white|🔺 up|🔻 down|➕ plus|➖ minus|✖️ multiply|➗ divide|🔁 repeat|🔄 refresh|▶️ play|⏸️ pause|⏹️ stop|⏭️ next|🆕 new|🆗 ok|🆙 up|🆒 cool|🆓 free|ℹ️ info|🔗 link|#️⃣ hash|🔟 ten|💲 dollar|©️ copyright|®️ registered|™️ trademark|🇱🇰 sri lanka flag|🇬🇧 uk flag|🇺🇸 us flag|🇦🇺 australia flag|🇮🇳 india flag"],
  ].map(([name, s]) => ({ name, items: s.split("|").map((x) => { const i = x.indexOf(" "); return { e: x.slice(0, i), k: x.slice(i + 1) }; }) }));
  const ALL = CATS.flatMap((c) => c.items);

  let pop = null, target = null, tab = "emoji";
  function close() { if (pop) { pop.remove(); pop = null; document.removeEventListener("mousedown", outside, true); document.removeEventListener("keydown", onKey, true); } }
  function outside(e) { if (pop && !pop.contains(e.target) && !e.target.closest("[data-picker],[data-moreact]")) close(); }
  function onKey(e) { if (e.key === "Escape") { e.stopPropagation(); close(); target?.ta.focus(); } }

  function insertAtCursor(ta, text) {
    const s = ta.selectionStart ?? ta.value.length, e = ta.selectionEnd ?? s;
    ta.value = ta.value.slice(0, s) + text + ta.value.slice(e);
    ta.selectionStart = ta.selectionEnd = s + text.length;
    ta.dispatchEvent(new Event("input"));
  }

  function open(anchor, ta, getTarget, startTab, pick) {
    if (pop && target?.ta === ta && tab === (startTab || tab)) { close(); return; }
    close();
    target = { ta, getTarget, pick };
    tab = startTab || "emoji";
    pop = document.createElement("div");
    pop.className = "picker";
    pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", "Emoji and stickers");
    document.body.appendChild(pop);
    render();
    const r = anchor.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(r.right - pop.offsetWidth, innerWidth - pop.offsetWidth - 8)) + "px";
    pop.style.top = (r.top - pop.offsetHeight - 8 > 52 ? r.top - pop.offsetHeight - 8 : Math.min(r.bottom + 8, innerHeight - pop.offsetHeight - 8)) + "px";
    setTimeout(() => { document.addEventListener("mousedown", outside, true); document.addEventListener("keydown", onKey, true); }, 0);
    pop.querySelector("input")?.focus();
  }

  function render(q = "") {
    if (!pop) return;
    pop.innerHTML = `<div class="pk-tabs ${target.pick ? "hidden" : ""}" role="tablist">
        <button type="button" role="tab" class="${tab === "emoji" ? "on" : ""}" data-tab="emoji">Emoji</button>
        <button type="button" role="tab" class="${tab === "stickers" ? "on" : ""}" data-tab="stickers">Stickers</button></div>
      <div class="pk-body"></div>`;
    pop.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => { tab = b.dataset.tab; render(); pop.querySelector("input")?.focus(); });
    if (tab === "emoji") renderEmoji(q); else renderStickers();
  }

  function renderEmoji(q) {
    const body = pop.querySelector(".pk-body");
    const recent = ls.get("recentEmoji", []);
    const list = q ? ALL.filter((x) => x.k.includes(q.toLowerCase())) : null;
    const grid = (items) => `<div class="pk-grid">${items.map((x) => `<button type="button" class="pk-e" data-e="${x.e}" title="${esc(x.k.split(" ")[0])}" aria-label="${esc(x.k.split(" ")[0])}">${x.e}</button>`).join("")}</div>`;
    body.innerHTML = `<div class="pk-search"><input type="text" placeholder="Search emoji" aria-label="Search emoji" value="${esc(q)}" spellcheck="false"></div>
      <div class="pk-scroll">${list ? (list.length ? grid(list) : `<div class="empty-note">No emoji found.</div>`)
        : (recent.length ? `<div class="pk-h">Recent</div>${grid(recent.map((e) => ({ e, k: "recent" })))}` : "") + CATS.map((c) => `<div class="pk-h">${c.name}</div>${grid(c.items)}`).join("")}</div>`;
    const inp = body.querySelector("input");
    inp.oninput = () => { const v = inp.value; renderEmoji(v); const i2 = pop.querySelector(".pk-search input"); i2.focus(); i2.setSelectionRange(v.length, v.length); };
    body.querySelectorAll("[data-e]").forEach((b) => b.onclick = (ev) => {
      const e = b.dataset.e;
      if (!target.pick) insertAtCursor(target.ta, e);
      ls.set("recentEmoji", [e, ...recent.filter((x) => x !== e)].slice(0, 24));
      if (target.pick) { close(); target.pick(e); } else if (!ev.shiftKey) { close(); target.ta.focus(); }
    });
  }

  async function renderStickers() {
    const body = pop.querySelector(".pk-body");
    const anim = !TSStickers.lite();
    body.innerHTML = `<div class="pk-scroll">
      <div class="pk-h">Team Space</div>
      <div class="pk-sgrid">${TSStickers.builtins().map((s) => `<button type="button" class="pk-s" data-b="${s.id}" title="${esc(s.label)}" aria-label="Send sticker: ${esc(s.label)}"><img src="${TSStickers.dataUrl(s.id, anim)}" alt="" width="72" height="72"></button>`).join("")}</div>
      <div class="pk-h pk-h-row"><span>My stickers</span><button type="button" class="btn sm" data-make>${I("plus", 14)}Make a sticker</button></div>
      <div class="pk-sgrid" id="pkMine"><div class="sk" style="height:72px"></div></div></div>`;
    body.querySelectorAll("[data-b]").forEach((b) => b.onclick = () => send({ sticker: true, builtin: b.dataset.b, name: b.title }));
    body.querySelector("[data-make]").onclick = () => { const t = target; close(); TSStickers.openMaker((st) => sendTo(t, { sticker: true, url: st.url, path: st.path, name: "Sticker" })); };
    const mine = await TSStickers.listMine();
    const box = pop?.querySelector("#pkMine"); if (!box) return;
    box.innerHTML = mine.length ? mine.map((s) => `<div class="pk-s mine"><button type="button" data-u="${esc(s.url)}" data-p="${esc(s.path)}" aria-label="Send my sticker"><img src="${esc(s.url)}" alt="" width="72" height="72" loading="lazy"></button><button type="button" class="pk-del" data-del="${esc(s.path)}" aria-label="Delete sticker">${I("close", 11)}</button></div>`).join("")
      : `<div class="empty-note" style="grid-column:1/-1">Turn any photo or PNG into a sticker — the background is removed for you.</div>`;
    box.querySelectorAll("[data-u]").forEach((b) => b.onclick = () => send({ sticker: true, url: b.dataset.u, path: b.dataset.p, name: "Sticker" }));
    box.querySelectorAll("[data-del]").forEach((b) => b.onclick = async () => { await TSStickers.removeMine(b.dataset.del); renderStickers(); });
  }

  function send(att) { const t = target; close(); sendTo(t, att); }
  async function sendTo(t, att) {
    const dest = t?.getTarget?.(); if (!dest || !S.sb) return;
    const key = keyOf(dest);
    const row = { user_id: S.me.id, content: "", attachments: [att] };
    if (dest.type === "dm") row.recipient_id = dest.id; else row.channel_id = dest.id;
    const { data, error } = await S.sb.from("messages").insert(row).select().single();
    if (error) return toast(/attachments|content_or_files/.test(error.message) ? "Stickers need supabase/v2.3-files.sql to be run first." : "Sticker not sent: " + error.message, { error: true });
    if (!S.cache.has(key)) await loadMessages(dest);
    const list = S.cache.get(key); if (!list.some((x) => x.id === data.id)) list.push(data);
    if (dest.type === "dm") S.recent.set(dest.id, data);
    rerenderKey(key);
    TSSound.play("sent");
    if (S.section === "chat") renderPane();
    t.ta.focus();
  }

  // composer buttons
  function wire(ta, getTarget) {
    const comp = ta.closest(".composer");
    comp.querySelectorAll("[data-picker]").forEach((b) => b.addEventListener("click", () => open(b, ta, getTarget, b.dataset.picker)));
    comp.querySelector("[data-link]")?.addEventListener("click", () => insertLink(ta));
  }
  function insertLink(ta) {
    const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
    const s0 = ta.selectionStart, s1 = ta.selectionEnd;
    openModal({
      title: "Insert a link",
      body: `<div class="field"><label for="lkText">Text to show</label><input class="inp" id="lkText" value="${esc(sel)}" placeholder="e.g. Campaign brief" autocomplete="off"></div>
        <div class="field"><label for="lkUrl">Link or email address</label><input class="inp" id="lkUrl" placeholder="https://… or you@example.com" autocomplete="off" spellcheck="false" autofocus><span class="err" id="lkErr" role="alert"></span></div>`,
      actions: [{ label: "Cancel" }, { label: "Insert", kind: "primary", onClick: () => {
        let url = $("#lkUrl").value.trim(); const text = $("#lkText").value.trim().replace(/[\[\]]/g, "");
        if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(url)) url = "mailto:" + url;
        else if (/^www\./i.test(url)) url = "https://" + url;
        if (!/^(https?:\/\/|mailto:)\S+$/i.test(url)) { $("#lkErr").textContent = "Enter a web link (https://…) or an email address."; return false; }
        ta.focus(); ta.setSelectionRange(s0, s1);
        const before = ta.value.slice(0, s0);
        const lead = before && !/\s$/.test(before) ? " " : "";
        insertAtCursor(ta, lead + (text ? `[${text}](${url})` : url.replace(/^mailto:/, "")) + " ");
      } }],
    });
  }

  window.TSPicker = { open, close, insertAtCursor, wire, pick: (anchor, cb) => open(anchor, { focus() {} }, null, "emoji", cb) };
  wire($("#composer"), () => (["channel", "dm"].includes(S.view.type) ? S.view : null));
  wire($("#mcomposer"), () => (typeof meetChatTarget === "function" ? meetChatTarget() : null));
})();
