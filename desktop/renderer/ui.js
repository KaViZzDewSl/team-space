// ============================================================
// Team Space — motion layer
//   Selections slide, lists re-order instead of jumping, menus open from where you clicked.
//   Under 250 ms, no bounce, exits faster than entrances, keyboard use is instant,
//   reduced motion or slow PC: short fades only.
// Loaded last. Wraps a few global functions from core/chat/details.
// ============================================================
(function () {
  const M = window.Motion;
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("lite");
  const can = () => !!M && !reduce();
  // office motion: short, no overshoot anywhere
  const OUT = [0.23, 1, 0.32, 1];
  const SPRING = { duration: 0.24, ease: OUT };
  const SNAP = { duration: 0.18, ease: OUT };
  /** Selections that travel: rests at y whatever happens, and starts from wherever it is right now. */
  function slideTo(el, y, animate) {
    const from = getComputedStyle(el).transform;
    el.getAnimations().forEach((x) => x.cancel());
    el.style.transform = `translateY(${y}px)`;
    if (animate && !reduce() && from !== "none") el.animate([{ transform: from }, { transform: `translateY(${y}px)` }], { duration: 220, easing: "cubic-bezier(.23,1,.32,1)" });
  }
  const anim = (el, kf, o = SPRING) => { if (!el) return null; if (!can()) return null; try { return M.animate(el, kf, o); } catch { return null; } };
  const fadeIn = (el, ms = 160) => el && el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, easing: "ease-out" });

  // last pointer position: menus and popovers grow from where you clicked
  let ptr = { x: innerWidth / 2, y: 80 };
  addEventListener("pointerdown", (e) => { ptr = { x: e.clientX, y: e.clientY }; }, true);
  let viaKeyboard = false;
  addEventListener("keydown", () => { viaKeyboard = true; }, true);
  addEventListener("pointerdown", () => { viaKeyboard = false; }, true);

  // ---------------- rail: labels as tooltips + sliding indicator ----------------
  $$("#appbar .ab").forEach((b) => { const l = b.querySelector(".ab-lbl"); if (l && !b.title) b.title = l.textContent; });
  const ind = $("#abInd");
  let indY = null;
  function railIndicator() {
    const a = $("#appbar .ab.active");
    if (!a) { ind.style.opacity = "0"; indY = null; return; }
    const y = a.offsetTop;
    if (y === indY) return;
    slideTo(ind, y, indY !== null && !viaKeyboard);
    ind.style.opacity = "1";
    indY = y;
  }

  // ---------------- list pane: search, create button, sliding selection, stagger ----------------
  const search = $("#paneSearch");
  const SEARCHABLE = new Set(["chat", "teams", "calls"]);
  function applySearch() {
    const q = search.value.trim().toLowerCase();
    const body = $("#paneBody");
    body.querySelectorAll(".row").forEach((r) => {
      const n = (r.querySelector(".r-name")?.textContent || "").toLowerCase();
      r.classList.toggle("hide", !!q && !n.includes(q));
    });
    body.querySelectorAll(".pane-sec").forEach((s) => s.classList.toggle("hide", !!q && !s.querySelector(".row:not(.hide)")));
    body.querySelectorAll(".vpeople").forEach((v) => v.classList.toggle("hide", !!q));
  }
  search.addEventListener("input", () => { applySearch(); placeSel(false); });
  search.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { search.value = ""; applySearch(); placeSel(false); }
    if (e.key === "Enter") { const r = $("#paneBody .row:not(.hide)"); r?.click(); }
  });

  let selTop = null, selSection = null, lastSection = null;
  function placeSel(animate = true) {
    const body = $("#paneBody");
    let el = body.querySelector(".sel-ind");
    const row = body.querySelector(".row.active:not(.hide)");
    if (!row) { if (el) el.style.opacity = "0"; selTop = null; return; }
    if (!el) { el = document.createElement("div"); el.className = "sel-ind"; el.setAttribute("aria-hidden", "true"); body.prepend(el); }
    const top = row.offsetTop, h = row.offsetHeight;
    el.style.height = h + "px";
    const same = selSection === S.section;
    if (top !== selTop || !el.style.transform) { slideTo(el, top, animate && same && !viaKeyboard && selTop !== null); el.style.opacity = "1"; }
    selTop = top; selSection = S.section;
  }

  // rows that change place glide there (a chat moving to the top, a task moving to Done)
  const spots = (box, sel, attr) => new Map([...box.querySelectorAll(sel)].map((r) => [r.dataset[attr], r.getBoundingClientRect().top]));
  function glide(box, sel, attr, was) {
    if (!can() || was.size > 80) return;
    let n = 0;
    box.querySelectorAll(sel).forEach((r) => {
      const y0 = was.get(r.dataset[attr]); if (y0 === undefined || n > 30) return;
      const d = y0 - r.getBoundingClientRect().top;
      if (Math.abs(d) > 1 && Math.abs(d) < 900) { n++; anim(r, { transform: [`translateY(${d}px)`, "translateY(0px)"] }, { duration: 0.22, ease: OUT }); }
    });
  }
  const _renderTasks = renderTasks;
  renderTasks = function () {
    const box = $("#tkList"), was = box && box._html ? spots(box, "[data-task]", "task") : null, tab = box?._tab;
    _renderTasks();
    const now = $("#tkList"); if (was && tab === TK.tab) glide(now, "[data-task]", "task", was);
    if (now) now._tab = TK.tab;
  };
  // the first look at Today draws the day from left to right, once
  const _renderTimeline = renderTimeline; let drawn = false;
  renderTimeline = function () {
    _renderTimeline();
    const t = $("#tdTime .tl"); if (!t || drawn) return; drawn = true;
    if (can()) t.animate([{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }], { duration: 420, easing: "cubic-bezier(.23,1,.32,1)" });
  };

  const _renderPane = renderPane;
  renderPane = function () {
    const pb = $("#paneBody"), h0 = pb._html, s0 = pb._sec, top0 = pb.scrollTop;
    const was = s0 === "chat" && S.section === "chat" && !document.hidden ? spots(pb, "[data-dm]", "dm") : null;
    _renderPane();
    if (was && pb._html !== h0 && pb.scrollTop === top0) glide(pb, "[data-dm]", "dm", was);
    const pane = $("#pane");
    pane.classList.toggle("no-search", !SEARCHABLE.has(S.section));
    // the create button (new chat / new channel)
    $$("#paneActions [data-new], #paneActions [data-newch]").forEach((b) => {
      if (b.classList.contains("create")) return;
      b.classList.add("create");
      b.innerHTML = I("plus", 20);
      b.setAttribute("aria-label", b.hasAttribute("data-new") ? "New chat" : "New channel");
    });
    if (search.value) applySearch();
    if (lastSection !== S.section) {
      if (lastSection !== null && SEARCHABLE.has(lastSection)) { search.value = ""; applySearch(); }
      lastSection = S.section;
    }
    placeSel(true);
  };

  // ---------------- views ----------------
  const _setView = setView;
  let lastViewKey = "";
  setView = function (v, opt) {
    const key = v.type + ":" + (v.id ?? "");
    const typeChanged = lastViewKey.split(":")[0] !== v.type;
    _setView(v, opt);
    railIndicator();
    if (key !== lastViewKey && lastViewKey && !viaKeyboard) {
      const el = document.getElementById(VIEW_EL[v.type]);
      if (el) {
        // a short fade is enough: people switch chats all day
        fadeIn(typeChanged || !["channel", "dm"].includes(v.type) ? el : $("#msgs"), 140);
      }
    }
    lastViewKey = key;
  };
  addEventListener("resize", () => { indY = null; railIndicator(); placeSel(false); });

  // ---------------- messages ----------------
  const _renderMessages = renderMessages;
  renderMessages = function (box, key, opt) {
    _renderMessages(box, key, opt);
    if (!can()) return;
    box.querySelectorAll(".m.new").forEach((m) => {
      anim(m, { opacity: [0, 1], transform: ["translateY(6px)", "translateY(0px)"] }, { duration: 0.18, ease: OUT });
      m.classList.remove("new");
    });
  };

  // ---------------- overlays ----------------
  function onShow(el, fn) {
    let shown = !el.classList.contains("hidden");
    new MutationObserver(() => {
      const now = !el.classList.contains("hidden");
      if (now && !shown) fn(el);
      shown = now;
    }).observe(el, { attributes: true, attributeFilter: ["class"] });
  }
  // menu: grow from the click point (popover rule), 0.96 → 1
  onShow($("#menu"), (m) => {
    if (viaKeyboard) return;
    const r = m.getBoundingClientRect();
    m.style.transformOrigin = `${Math.max(0, Math.min(r.width, ptr.x - r.left))}px ${Math.max(0, Math.min(r.height, ptr.y - r.top))}px`;
    if (!can()) return fadeIn(m, 120);
    anim(m, { opacity: [0, 1], transform: ["scale(.97)", "scale(1)"] }, { duration: 0.15, ease: OUT });
  });
  // sheets (modals): backdrop fades, card rises from slightly below (modals stay centred)
  onShow($("#modalBg"), (bg) => {
    if (!can()) return fadeIn(bg, 140);
    anim(bg, { opacity: [0, 1] }, { duration: 0.15, ease: "easeOut" });
    anim($("#modal"), { opacity: [0, 1], transform: ["translateY(8px) scale(.985)", "translateY(0px) scale(1)"] }, { duration: 0.2, ease: OUT });
  });
  // search palette: no animation (it's opened from the keyboard many times a day)
  onShow($("#incoming"), (el) => {
    if (!can()) return fadeIn(el, 160);
    anim(el, { opacity: [0, 1], transform: ["translateY(-12px)", "translateY(0px)"] }, SPRING);
  });
  // emoji / sticker picker grows from its button
  new MutationObserver((muts) => {
    muts.forEach((mu) => mu.addedNodes.forEach((n) => {
      if (n.nodeType !== 1) return;
      if (n.classList.contains("picker")) {
        const r = n.getBoundingClientRect();
        n.style.transformOrigin = `${Math.max(0, Math.min(r.width, ptr.x - r.left))}px ${r.height}px`;
        anim(n, { opacity: [0, 1], transform: ["scale(.97)", "scale(1)"] }, { duration: 0.15, ease: OUT });
      }
      if (n.classList.contains("lightbox")) anim(n.querySelector(".lb-stage img"), { opacity: [0, 1], transform: ["scale(.94)", "scale(1)"] }, SPRING);
    }));
  }).observe(document.body, { childList: true });
  new MutationObserver((muts) => muts.forEach((mu) => mu.addedNodes.forEach((n) => {
    if (n.nodeType === 1) anim(n, { opacity: [0, 1], transform: ["translateY(-10px)", "translateY(0px)"] }, SPRING);
  }))).observe($("#banners"), { childList: true });

  // toasts: spring up from the bottom, leave faster than they came
  toast = function (msg, opt = {}) {
    const t = document.createElement("div");
    t.className = "toast" + (opt.error ? " err" : "");
    t.setAttribute("role", opt.error ? "alert" : "status");
    t.innerHTML = `<span>${esc(msg)}</span>${opt.action ? `<button class="ta" type="button">${esc(opt.action)}</button>` : ""}`;
    const leave = () => {
      if (t._gone) return; t._gone = true;
      const a = can() ? M.animate(t, { opacity: [1, 0], transform: ["translateY(0px)", "translateY(6px)"] }, { duration: 0.14, ease: [0.4, 0, 1, 1] }) : null;
      a ? a.finished.then(() => t.remove()) : t.remove();
    };
    if (opt.action) t.querySelector(".ta").addEventListener("click", () => { opt.onAction?.(); leave(); });
    $("#toasts").appendChild(t);
    anim(t, { opacity: [0, 1], transform: ["translateY(10px)", "translateY(0px)"] }, SPRING);
    let timer = setTimeout(leave, opt.ms || 3200);
    t.addEventListener("mouseenter", () => clearTimeout(timer));
    t.addEventListener("mouseleave", () => { timer = setTimeout(leave, 1600); });
  };

  // ---------------- theme: a short cross-fade ----------------
  function themeSwitch(to) {
    if (!document.startViewTransition || reduce()) return applyTheme(to);
    document.startViewTransition(() => applyTheme(to));
  }
  window.tsThemeSwitch = themeSwitch;
  $("#themeBtn").addEventListener("click", (e) => {
    e.stopImmediatePropagation();
    themeSwitch(S.theme === "dark" ? "light" : "dark");
  }, true);

  /** Open/close an accordion body with a spring on its height (called by details.js). */
  window.springAccordion = (acc, open) => {
    const b = acc.querySelector(".acc-b");
    acc.classList.toggle("open", open);
    if (!can()) return;
    const h = b.scrollHeight;
    b.style.visibility = "visible";
    b.style.height = open ? "0px" : h + "px";
    const a = M.animate(b, { height: open ? [0, h] : [h, 0] }, open ? { duration: 0.22, ease: OUT } : { duration: 0.16, ease: OUT });
    a.finished.then(() => { b.style.height = b.style.visibility = ""; });
  };

  // first paint
  requestAnimationFrame(() => { railIndicator(); placeSel(false); });
})();
