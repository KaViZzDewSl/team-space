// ============================================================
// Avatars — original anime-style illustrated avatars (SVG, no files, no network)
//   TSAvatar.url(seed)  → data: URL of a 120×120 illustrated bust (cached)
//   TSAvatar.forUser(uid, avatar_url) → the right picture for a person:
//       https://…        → their uploaded photo
//       "ts-avatar:N"    → the preset they picked (N = 1…24)
//       empty            → a default drawn from their user id (stable, unique-ish)
//   TSAvatar.presets     → number of presets in the picker
// Every part is drawn here: big glossy eyes, bangs, blush. Nothing is copied from an existing character.
// ============================================================
(function () {
  const SKIN = ["#ffe3d1", "#f8d3b8", "#eec19f", "#dba67f", "#bb8360", "#8e5c3f"];
  const HAIR = ["#2b2233", "#4a3226", "#8b5a2b", "#e8bb63", "#df6b5a", "#6b7cff", "#f28db2", "#7c5ce0", "#36a58a", "#9ec3ff"];
  const EYES = ["#3b6cf6", "#22a866", "#8b5a2b", "#7357e8", "#e5484d", "#2f2a3a", "#0ea5b7"];
  const BG = ["#dce7ff", "#ffe1ec", "#dff5e9", "#fff0d4", "#ece6ff", "#dcf3f7", "#ffe6dc"];
  const SHIRT = ["#2a62e8", "#f0659d", "#22a866", "#f2a41a", "#7357e8", "#1a2133", "#0ea5b7"];
  const STYLES = ["short", "bob", "long", "spiky", "bun", "pony", "curly", "side"];

  const shade = (hex, amt) => { // darken (amt < 0) or lighten (amt > 0)
    const n = parseInt(hex.slice(1), 16);
    const f = (c) => Math.max(0, Math.min(255, Math.round(c + (amt < 0 ? c * amt : (255 - c) * amt))));
    return "#" + [f(n >> 16), f((n >> 8) & 255), f(n & 255)].map((c) => c.toString(16).padStart(2, "0")).join("");
  };
  function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  const pick = (r, a) => a[Math.floor(r() * a.length)];

  // ---- hair: back layer (behind the head) + front layer (bangs) ----
  const HAIR_BACK = {
    bob:   "M28 66C24 34 42 19 60 19S96 34 92 66L94 86C88 91 81 88 81 81H39C39 88 32 91 26 86Z",
    long:  "M27 66C23 31 43 17 60 17S97 31 93 66L97 112 81 113 82 82H38L39 113 23 112Z",
    pony:  "M82 44C101 46 105 72 97 94 95 76 90 62 82 56Z",
    bun:   "M60 7A13 13 0 1 1 59.9 7Z",
    side:  "M30 62C27 34 44 20 60 20S93 34 90 62L91 74C86 78 82 76 82 70H38V92C33 94 29 90 29 84Z",
  };
  const HAIR_FRONT = {
    short: "M34 60C30 36 44 22 62 22S90 36 86 60C84 49 78 41 70 39 64 45 50 47 40 45 37 49 35 54 34 60Z",
    bob:   "M35 54C35 34 46 25 60 25S85 34 85 54C81 47 75 45 71 47L65 42 59 49 51 42 45 49C40 47 37 50 35 54Z",
    long:  "M35 58C32 34 48 22 62 23S88 38 85 58C80 44 70 38 58 38 50 42 42 48 35 58Z",
    spiky: "M32 58 28 44 38 46 34 30 46 38 50 21 58 34 66 19 70 34 81 25 80 40 92 40 86 54C80 44 72 40 60 40S40 46 32 58Z",
    bun:   "M36 54C36 34 46 26 60 26S84 34 84 54C78 42 70 38 60 38S42 42 36 54Z",
    pony:  "M35 56C33 34 47 24 61 24S86 34 85 56C80 46 74 41 66 40 58 44 46 46 35 56Z",
    curly: "M33 58C27 52 29 42 35 39 33 31 41 25 48 28 51 20 62 19 66 26 72 21 81 25 81 32 89 33 91 43 87 49 89 54 87 58 85 58 82 46 72 40 60 40S38 46 35 58Z",
    side:  "M35 60C31 36 46 23 62 23S88 36 85 56C78 40 62 34 48 44 43 48 38 53 35 60Z",
  };

  // ---- outfits by level: the higher the level, the more "dressed up" the character ----
  //   intern: hoodie + lanyard ID · assistant: polo · executive: shirt + cardigan + pen
  //   manager: blazer + shirt + tie · admin: dark suit + tie + gold pin + pocket square
  const SUITS = ["#1f2a44", "#2b2f3a", "#23395d", "#3a2f4f"];
  const TIES = ["#e5484d", "#2a62e8", "#7357e8", "#0ea5b7", "#f2a41a"];
  function outfit(level, shirt, r) {
    const dark = shade(shirt, -0.25), light = shade(shirt, 0.35);
    const BODY = "M21 122C23 101 40 94 60 94S97 101 99 122Z";
    if (level === "intern") return {
      base: `<path d="${BODY}" fill="${shirt}"/>`,
      top: `<path d="M42 99Q60 114 78 99" stroke="${dark}" stroke-width="5" fill="none" stroke-linecap="round"/>
        <path d="M54.5 104 53.5 113M65.5 104 66.5 113" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M45 97 57.5 115M75 97 62.5 115" stroke="#2a62e8" stroke-width="2" fill="none"/>
        <rect x="53.5" y="113.5" width="13" height="9.5" rx="1.8" fill="#fff" stroke="#c9d3ea" stroke-width=".8"/><rect x="55.5" y="115.5" width="9" height="2" rx="1" fill="#2a62e8"/>`,
    };
    if (level === "executive") return {
      base: `<path d="${BODY}" fill="#f4f6fb"/><path d="M21 122C23 104 34 97 47 95L56 122Z" fill="${shirt}"/><path d="M99 122C97 104 86 97 73 95L64 122Z" fill="${shirt}"/>`,
      top: `<path d="M50 94 60 105 55 109 48 97Z M70 94 60 105 65 109 72 97Z" fill="#fff" stroke="#d6dcea" stroke-width=".8"/>
        <path d="M60 105V122" stroke="#d6dcea" stroke-width="1"/><circle cx="60" cy="111" r=".9" fill="#b8c2d8"/><circle cx="60" cy="117" r=".9" fill="#b8c2d8"/>
        <rect x="69" y="110" width="2" height="8" rx="1" fill="${pick(r, TIES)}"/>`,
    };
    if (level === "manager" || level === "admin") {
      const suit = level === "admin" ? "#1b2236" : pick(r, SUITS), tie = level === "admin" ? "#c8962e" : pick(r, TIES), lap = shade(suit, 0.18);
      return {
        base: `<path d="${BODY}" fill="${suit}"/><path d="M47 95 60 122 73 95Z" fill="#fff"/>`,
        top: `<path d="M57.6 99h4.8l1.4 3.4-1.6 15.6-2.2 3-2.2-3-1.6-15.6Z" fill="${tie}"/><path d="M57.6 99h4.8l-.8 3.4h-3.2Z" fill="${shade(tie, -0.25)}"/>
          <path d="M47 95 58 120 52 106 45 100Z" fill="${lap}"/><path d="M73 95 62 120 68 106 75 100Z" fill="${lap}"/>
          <path d="M50 95 60 101 70 95" stroke="#e7ebf4" stroke-width="2" fill="none"/>` +
          (level === "admin"
            ? `<g transform="translate(43 109)"><path d="M0-4.2 1.2-1.3 4.3-1.1 1.9.9 2.7 4 0 2.3-2.7 4-1.9.9-4.3-1.1-1.2-1.3Z" fill="#f5c451" stroke="#fff" stroke-width=".7"/></g><path d="M74 108l4-2 3 3-6 1Z" fill="#f5c451"/>`
            : `<path d="M75 108.5h6" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".9"/>`),
      };
    }
    // assistant (default): polo with a soft collar and placket
    return {
      base: `<path d="${BODY}" fill="${shirt}"/>`,
      top: `<path d="M50 94 60 103 55.5 108 48.5 97Z M70 94 60 103 64.5 108 71.5 97Z" fill="${light}"/>
        <path d="M60 103V114" stroke="${dark}" stroke-width="1.2"/><circle cx="60" cy="107.5" r=".9" fill="${light}"/><circle cx="60" cy="111.5" r=".9" fill="${light}"/>`,
    };
  }
  // backgrounds get a little richer with each level
  function backdrop(level, bg, id) {
    if (level === "admin") return `<defs><radialGradient id="${id}g" cx=".5" cy=".38" r=".7"><stop offset="0" stop-color="#fff7dd"/><stop offset="1" stop-color="#f6d98e"/></radialGradient></defs>
      <rect width="120" height="120" fill="url(#${id}g)"/>
      <g fill="#fff"><path d="M18 26l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6Z"/><path d="M100 36l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2Z" opacity=".9"/><path d="M92 14l.9 2.2 2.2.9-2.2.9-.9 2.2-.9-2.2-2.2-.9 2.2-.9Z" opacity=".8"/></g>`;
    if (level === "manager") return `<defs><radialGradient id="${id}g" cx=".5" cy=".4" r=".75"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="${bg}"/></radialGradient></defs>
      <rect width="120" height="120" fill="url(#${id}g)"/><circle cx="60" cy="56" r="44" fill="none" stroke="#fff" stroke-width="3" opacity=".5"/>`;
    if (level === "executive") return `<rect width="120" height="120" fill="${bg}"/><circle cx="96" cy="20" r="26" fill="#fff" opacity=".35"/><circle cx="18" cy="96" r="20" fill="#fff" opacity=".25"/>`;
    if (level === "intern") return `<rect width="120" height="120" fill="${bg}"/>`;
    return `<rect width="120" height="120" fill="${bg}"/><circle cx="96" cy="20" r="26" fill="#fff" opacity=".35"/>`;
  }

  function draw(seed, level = "assistant") {
    const r = rng(Math.imul(seed, 2654435761));
    const skin = pick(r, SKIN), hair = pick(r, HAIR), eye = pick(r, EYES), bg = pick(r, BG), shirt = pick(r, SHIRT), style = pick(r, STYLES);
    const glasses = r() < 0.22, clip = !glasses && r() < 0.28, phones = !glasses && !clip && r() < 0.14;
    const mouth = pick(r, ["smile", "smile", "open", "cat", "small"]);
    const hairDark = shade(hair, -0.28), skinDark = shade(skin, -0.12), eyeDark = shade(eye, -0.45);
    const id = "a" + (seed >>> 0).toString(36) + level.slice(0, 2);
    const fit = outfit(level, shirt, r);
    const back = HAIR_BACK[style] ? `<path d="${HAIR_BACK[style]}" fill="${hairDark}"/>` : "";
    const eyeG = (cx) => `
      <ellipse cx="${cx}" cy="63" rx="5.6" ry="6.8" fill="#fff"/>
      <ellipse cx="${cx}" cy="63.6" rx="4.9" ry="6.1" fill="url(#${id}i)"/>
      <ellipse cx="${cx}" cy="64.6" rx="2.5" ry="3.3" fill="${eyeDark}"/>
      <circle cx="${cx - 1.7}" cy="60.6" r="1.9" fill="#fff"/><circle cx="${cx + 1.9}" cy="66.6" r=".95" fill="#fff" opacity=".9"/>
      <path d="M${cx - 6.6} 58.6Q${cx} 53.4 ${cx + 6.6} 58.4" stroke="#2a1f2e" stroke-width="2.3" fill="none" stroke-linecap="round"/>`;
    const brows = `<path d="M44 52.5Q49 50.4 53.5 52M66.5 52Q71 50.4 76 52.5" stroke="${hairDark}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;
    const mouths = {
      smile: `<path d="M56 76.4Q60 79.6 64 76.4" stroke="#9b3f4a" stroke-width="1.7" fill="none" stroke-linecap="round"/>`,
      open: `<path d="M56 75.6Q60 75 64 75.6Q63 80.4 60 80.4T56 75.6Z" fill="#9b3f4a"/><path d="M57.6 78.8Q60 80.6 62.4 78.8" fill="#f08a9c"/>`,
      cat: `<path d="M55.4 75.8Q57.7 78.4 60 75.8Q62.3 78.4 64.6 75.8" stroke="#9b3f4a" stroke-width="1.6" fill="none" stroke-linecap="round"/>`,
      small: `<ellipse cx="60" cy="77" rx="1.9" ry="1.4" fill="#9b3f4a"/>`,
    };
    const acc = glasses
      ? `<g fill="none" stroke="#2a2f3e" stroke-width="1.6"><circle cx="49" cy="63" r="8"/><circle cx="71" cy="63" r="8"/><path d="M57 62.4Q60 60.6 63 62.4M41 61.4 35.6 59.4M79 61.4 84.4 59.4"/></g><path d="M44 58.4Q47 56.6 50 57.4" stroke="#fff" stroke-width="1.2" opacity=".7" fill="none"/>`
      : clip ? `<g transform="translate(76 34) rotate(18)"><path d="M0-6 1.8-1.8 6.4-1.6 2.8 1.2 4 5.8 0 3.2-4 5.8-2.8 1.2-6.4-1.6-1.8-1.8Z" fill="#ffd43b" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/></g>`
      : phones ? `<path d="M31 60C30 36 44 23 60 23S90 36 89 60" stroke="#2a2f3e" stroke-width="4" fill="none"/><rect x="26" y="54" width="10" height="16" rx="5" fill="#f0659d"/><rect x="84" y="54" width="10" height="16" rx="5" fill="#f0659d"/>`
      : "";
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs>
        <radialGradient id="${id}i" cx=".5" cy=".3" r=".8"><stop offset="0" stop-color="${shade(eye, 0.35)}"/><stop offset=".55" stop-color="${eye}"/><stop offset="1" stop-color="${eyeDark}"/></radialGradient>
        <clipPath id="${id}c"><circle cx="60" cy="60" r="60"/></clipPath></defs>
      <g clip-path="url(#${id}c)">
        ${backdrop(level, bg, id)}
        <g transform="translate(60 55) scale(.98) translate(-60 -64)">
        ${back}
        ${fit.base}
        <rect x="52.5" y="80" width="15" height="16" rx="6" fill="${skinDark}"/>
        ${fit.top}
        <ellipse cx="35.4" cy="65" rx="4" ry="5.4" fill="${skinDark}"/><ellipse cx="84.6" cy="65" rx="4" ry="5.4" fill="${skinDark}"/>
        <path d="M36 58C36 40 46 30 60 30S84 40 84 58C84 74 74 88 60 88S36 74 36 58Z" fill="${skin}"/>
        <ellipse cx="44" cy="72.6" rx="4.8" ry="2.6" fill="#ff8fa6" opacity=".45"/><ellipse cx="76" cy="72.6" rx="4.8" ry="2.6" fill="#ff8fa6" opacity=".45"/>
        ${eyeG(49)}${eyeG(71)}${brows}
        <path d="M60.4 69.4 59.4 71.4" stroke="${skinDark}" stroke-width="1.4" stroke-linecap="round"/>
        ${mouths[mouth]}
        <path d="${HAIR_FRONT[style]}" fill="${hair}"/>
        <path d="${HAIR_FRONT[style]}" fill="none" stroke="${hairDark}" stroke-width=".8" opacity=".5"/>
        <path d="M44 34Q52 28 62 29" stroke="#fff" stroke-width="2.4" opacity=".35" fill="none" stroke-linecap="round"/>
        ${acc}
        </g>
      </g></svg>`;
  }

  const LEVELS = ["intern", "assistant", "executive", "manager", "admin"];
  const cache = new Map();
  function url(seed, level = "assistant") {
    seed = seed >>> 0;
    if (!LEVELS.includes(level)) level = "assistant";
    const k = seed + ":" + level;
    if (!cache.has(k)) cache.set(k, "data:image/svg+xml;charset=utf-8," + encodeURIComponent(draw(seed, level)));
    return cache.get(k);
  }
  const PRESETS = 24;
  // presets use their own seed space so they never collide with someone's default
  const presetSeed = (n) => 9000 + n * 7919;
  function hashStr(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  /** level: intern | assistant | executive | manager | admin — dresses the illustration for the role */
  function forUser(uid, avatarUrl, level) {
    const v = String(avatarUrl || "");
    if (/^https:\/\//.test(v)) return { src: v, photo: true };
    const m = v.match(/^ts-avatar:(\d{1,3})$/);
    if (m && +m[1] >= 1 && +m[1] <= PRESETS) return { src: url(presetSeed(+m[1]), level), preset: +m[1] };
    return { src: url(hashStr(uid), level), auto: true };
  }
  window.TSAvatar = { url, forUser, levels: LEVELS, presets: PRESETS, presetUrl: (n, level) => url(presetSeed(n), level) };
})();
