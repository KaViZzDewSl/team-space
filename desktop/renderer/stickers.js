// ============================================================
// Stickers
//   · built-in animated stickers drawn from the app's chat bubble (SVG + SMIL,
//     so they animate inside a plain <img> with no extra libraries)
//   · "My stickers": the employee's own stickers made with the sticker maker
//     (PNG / JPG → background removed → white outline → 512 px WebP)
// ============================================================
(function () {
  // ============================================================
  // "Gate" — the Team Space chat-bubble mark as a mascot. One consistent style for every sticker:
  //   glossy layered body · white die-cut border with soft shadow · face on the door ·
  //   coloured label pill. Drawn in a 200 × 200 box; body spans x 38–162, y 32–156.
  // ============================================================
  
  const SIL = "M332 292H692a80 80 0 0 1 80 80V692a80 80 0 0 1-80 80H392L262 846c-11 9-24 4-21-10l11-66V372a80 80 0 0 1 80-80Z";
  const DOOR_D = "M462 485H552a80 80 0 0 1 80 80V655a80 80 0 0 1-80 80H462a80 80 0 0 1-80-80V565a80 80 0 0 1 80-80Z";   // the face plate
  const T = "translate(100 84) scale(.2) translate(-507 -560)";   // mark units → sticker space
  const ink = "#0B2F5E";
  const DEFS = `<defs>
    <linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B9ACFF"/><stop offset="1" stop-color="#7C66DC"/></linearGradient>
    <linearGradient id="gb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4AAEF5"/><stop offset="1" stop-color="#1A78D2"/></linearGradient>
    <linearGradient id="gc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2479DB"/><stop offset="1" stop-color="#1257B4"/></linearGradient>
    <linearGradient id="gd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0F4C97"/><stop offset="1" stop-color="#0A3672"/></linearGradient>
    <linearGradient id="gdoor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".7" stop-color="#F1F8FF"/><stop offset="1" stop-color="#D6EBFF"/></linearGradient>
    <radialGradient id="gcheek"><stop offset="0" stop-color="#FF7FA3" stop-opacity=".85"/><stop offset="1" stop-color="#FF7FA3" stop-opacity="0"/></radialGradient>
    <filter id="ds" x="-25%" y="-25%" width="150%" height="150%"><feDropShadow dx="0" dy="3" stdDeviation="3.2" flood-color="#0A2E5C" flood-opacity=".30"/></filter>
    <filter id="ds2" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="1.5" stdDeviation="1.6" flood-color="#0A2E5C" flood-opacity=".28"/></filter>
  </defs>`;

  /** The mascot. face = markup in sticker space; door = custom door markup in logo units. */
  function body(face = "", door = null) {
    return `<g filter="url(#ds)"><path transform="${T}" d="${SIL}" fill="#fff" stroke="#fff" stroke-width="64" stroke-linejoin="round"/></g>
      <g transform="${T}">
        <path fill="url(#ga)" d="${SIL}"/>

        <ellipse cx="396" cy="404" rx="108" ry="34" fill="#fff" opacity=".42" transform="rotate(-32 396 404)"/>
        <ellipse cx="318" cy="470" rx="16" ry="16" fill="#fff" opacity=".5"/>
        ${door ?? `<path fill="url(#gdoor)" d="${DOOR_D}"/>`}
      </g>${face}`;
  }

  // ----- faces (door spans x 75–125, y 67–129 in sticker space) -----
  const eye = (x, y = 92, rx = 3.7, ry = 4.8, blink = true) => `<g><ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${ink}">${blink ? `<animate attributeName="ry" values="${ry};${ry};.6;${ry}" keyTimes="0;.9;.95;1" dur="3.4s" repeatCount="indefinite"/>` : ""}</ellipse><circle cx="${x + 1.3}" cy="${y - 1.8}" r="1.3" fill="#fff">${blink ? `<animate attributeName="opacity" values="1;1;0;1" keyTimes="0;.9;.95;1" dur="3.4s" repeatCount="indefinite"/>` : ""}</circle></g>`;
  const arc = (d) => `<path d="${d}" stroke="${ink}" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  const F = {
    eyes: eye(91) + eye(109),
    upEyes: eye(93, 88, 3.4, 4.4, false) + eye(111, 88, 3.4, 4.4, false),
    happyEyes: arc("M86 93q5-6.5 10 0M104 93q5-6.5 10 0"),
    closedEyes: arc("M86 91q5 4.5 10 0M104 91q5 4.5 10 0"),
    wowEyes: `<circle cx="91" cy="90" r="5.8" fill="#fff" stroke="${ink}" stroke-width="2.4"/><circle cx="109" cy="90" r="5.8" fill="#fff" stroke="${ink}" stroke-width="2.4"/><circle cx="91" cy="91" r="2.6" fill="${ink}"/><circle cx="109" cy="91" r="2.6" fill="${ink}"/>`,
    sadEyes: eye(91, 93, 3.4, 4.2) + eye(109, 93, 3.4, 4.2) + arc("M85 85l7 2.5M115 85l-7 2.5"),
    smile: arc("M92 102q8 7.5 16 0"),
    grin: `<path d="M88.5 100h23q-1.5 13-11.5 13t-11.5-13z" fill="${ink}"/><path d="M93.5 108.5q6.5 4 13 0" stroke="#FF6F8E" stroke-width="3.4" fill="none" stroke-linecap="round"/>`,
    oMouth: `<ellipse cx="100" cy="107" rx="4.6" ry="5.8" fill="${ink}"/>`,
    frown: arc("M93 109q7-6 14 0"),
    flat: arc("M95 105h10"),
    smirk: arc("M93 104q8 4 15-2"),
    blush: `<ellipse cx="82.5" cy="100" rx="5.5" ry="3.4" fill="url(#gcheek)"/><ellipse cx="117.5" cy="100" rx="5.5" ry="3.4" fill="url(#gcheek)"/>`,
  };

  // ----- motion helpers (SMIL: animates inside a plain <img>, no library) -----
  const bounce = (dy = 6, dur = ".7s") => `<animateTransform attributeName="transform" type="translate" values="0 0;0 -${dy};0 0" dur="${dur}" repeatCount="indefinite" calcMode="spline" keyTimes="0;.5;1" keySplines=".3 0 .6 1;.4 0 .7 1"/>`;
  const sway = (deg = 4, dur = "1.6s", cx = 100, cy = 156) => `<animateTransform attributeName="transform" type="rotate" values="0 ${cx} ${cy};-${deg} ${cx} ${cy};0 ${cx} ${cy};${deg} ${cx} ${cy};0 ${cx} ${cy}" dur="${dur}" repeatCount="indefinite"/>`;
  // scale around a point (SMIL scales around 0,0)
  const around = (cx, cy, inner, anim) => `<g transform="translate(${cx} ${cy})"><g>${anim}<g transform="translate(${-cx} ${-cy})">${inner}</g></g></g>`;
  const pulse = (cx, cy, inner, a = .9, b = 1.08, dur = "1s") => around(cx, cy, inner, `<animateTransform attributeName="transform" type="scale" values="${a};${b};${a}" dur="${dur}" repeatCount="indefinite" calcMode="spline" keyTimes="0;.5;1" keySplines=".4 0 .6 1;.4 0 .6 1"/>`);
  const float = (inner, dy = 30, dur = 1.8, delay = 0) => `<g opacity="0">${inner}<animateTransform attributeName="transform" type="translate" values="0 0;0 -${dy}" dur="${dur}s" begin="${delay}s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.2;.7;1" dur="${dur}s" begin="${delay}s" repeatCount="indefinite"/></g>`;
  const blinkIn = (inner, dur = 1.2, delay = 0) => `<g>${inner}<animate attributeName="opacity" values=".15;1;.15" dur="${dur}s" begin="${delay}s" repeatCount="indefinite"/></g>`;
  const sparkle = (x, y, s = 1, c = "#FFD43B", delay = 0) => `<g transform="translate(${x} ${y}) scale(${s})">${blinkIn(`<path d="M0-9C1-2 2-1 9 0 2 1 1 2 0 9-1 2-2 1-9 0-2-1-1-2 0-9z" fill="${c}"/>`, 1.4, delay)}</g>`;

  // ----- label pill -----
  const PILL = { blue: ["#2C9BF0", "#1260C2"], pink: ["#FF6A92", "#D6336C"], amber: ["#FFB531", "#E07B00"], violet: ["#9C88FF", "#6246D8"], green: ["#34C77B", "#12935A"], red: ["#FF6B6B", "#D63A4C"], slate: ["#8394AD", "#55657F"], teal: ["#2ED3C6", "#0E9C9A"] };
  function label(text, tone = "blue") {
    const [c1, c2] = PILL[tone] || PILL.blue;
    const w = Math.max(60, Math.round(text.length * 10.2 + 30)), x = 100 - w / 2;
    return `<linearGradient id="gp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>
      <g filter="url(#ds2)"><rect x="${x}" y="158" width="${w}" height="30" rx="15" fill="url(#gp)" stroke="#fff" stroke-width="4" paint-order="stroke"/></g>
      <text x="100" y="178.5" text-anchor="middle" font-family="Segoe UI Variable Display, Segoe UI, Arial, sans-serif" font-size="16" font-weight="800" letter-spacing=".3" fill="#fff">${text}</text>`;
  }
  // a prop with its own white sticker edge
  const prop = (inner) => `<g filter="url(#ds2)">${inner}</g>`;
  const heart = (s, c) => `<path transform="scale(${s})" d="M0 4C0-1.5 6.5-3.5 8 1.8 9.5-3.5 16-1.5 16 4 16 9.5 8 14.5 8 14.5S0 9.5 0 4z" fill="${c}" stroke="#fff" stroke-width="${2.4 / s}" paint-order="stroke"/>`;

  const DEF = {
    wave: { label: "Hi!", draw: () => `<g>${body(F.eyes + F.smile + F.blush)}${bounce(3, "1.2s")}</g>
      <g transform="translate(152 66)">${prop(`<g><path d="M0 20c-7-9-5-22 4-24 2-9 11-9 13-2 7-2 11 5 9 11 7 2 7 11 0 15-7 9-19 9-26 0z" fill="#FFC83D" stroke="#fff" stroke-width="3" paint-order="stroke"/><path d="M6 6l4 9M14 3l3 10M21 8l1 8" stroke="#D99A00" stroke-width="1.6" stroke-linecap="round"/><animateTransform attributeName="transform" type="rotate" values="-20 10 26;22 10 26;-20 10 26" dur=".9s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.5;1" keySplines=".4 0 .6 1;.4 0 .6 1"/></g>`)}</g>
      ${sparkle(40, 44, .9, "#7FD3FF")}${label("Hi!")}` },
    laugh: { label: "Haha", draw: () => `<g>${body(F.happyEyes + F.grin + F.blush + `<path d="M79 88q-4 6 0 10M121 88q4 6 0 10" stroke="#5CC8FF" stroke-width="3" fill="none" stroke-linecap="round"><animate attributeName="opacity" values="0;1;0" dur=".7s" repeatCount="indefinite"/></path>`)}${bounce(6, ".5s")}</g>
      <g font-family="Segoe UI Variable Display, Segoe UI, Arial" font-weight="900" fill="#1F84D9" stroke="#fff" stroke-width="4" paint-order="stroke"><text x="16" y="48" font-size="18" transform="rotate(-14 16 48)">HA<animate attributeName="opacity" values="0;1;0" dur="1s" repeatCount="indefinite"/></text><text x="150" y="38" font-size="22" transform="rotate(12 150 38)">HA<animate attributeName="opacity" values="0;1;0" dur="1s" begin=".45s" repeatCount="indefinite"/></text></g>
      ${label("Haha", "amber")}` },
    love: { label: "Love it", draw: () => `<g>${body(F.closedEyes + F.smile + F.blush)}${bounce(3, "1.4s")}</g>
      <g transform="translate(30 76)">${float(heart(1.4, "#FF4F7E"), 40, 1.8, 0)}</g><g transform="translate(146 66)">${float(heart(1.7, "#FF6F96"), 44, 1.8, .6)}</g><g transform="translate(90 30)">${float(heart(1.1, "#E8366A"), 30, 1.8, 1.2)}</g>
      ${label("Love it", "pink")}` },
    thumbs: { label: "Nice!", draw: () => `<g>${body(F.eyes + F.smile + F.blush)}</g>
      <g transform="translate(146 84)">${pulse(18, 22, prop(`<path d="M0 12h9v24H0zM9 14l9-15c4.5-2.5 9 2 7 6.5l-3.5 9h13c4.5 0 6.5 4.5 5.5 7.5l-4.5 14c-1 3-3.5 4-6.5 4H9z" fill="#FFC83D" stroke="#fff" stroke-width="3" stroke-linejoin="round" paint-order="stroke"/><path d="M9 14v22" stroke="#D99A00" stroke-width="1.6"/>`), .86, 1.08, "1s")}</g>
      ${sparkle(150, 64, .8)}${label("Nice!", "green")}` },
    party: { label: "Yay!", draw: () => { const c = ["#7C66DC", "#FFC83D", "#FF5C8A", "#34C77B", "#9C88FF"]; let conf = ""; for (let i = 0; i < 16; i++) { const x = 12 + i * 11.5, d = (i % 5) * .22; conf += `<rect x="${x}" y="-12" width="6" height="10" rx="2" fill="${c[i % 5]}"><animateTransform attributeName="transform" type="translate" values="0 0;${i % 2 ? 10 : -10} 210" dur="${1.5 + (i % 3) * .35}s" begin="${d}s" repeatCount="indefinite"/><animateTransform attributeName="transform" type="rotate" values="0 ${x} 0;360 ${x} 0" dur="1.1s" repeatCount="indefinite" additive="sum"/></rect>`; } return `${conf}<g>${body(F.happyEyes + F.grin + F.blush)}${bounce(8, ".6s")}</g><g transform="translate(140 40) rotate(20)">${prop(`<path d="M0 30L14 0l14 30z" fill="#9C88FF" stroke="#fff" stroke-width="3" stroke-linejoin="round" paint-order="stroke"/><path d="M5 20h18M9 11h10" stroke="#FFD43B" stroke-width="3" stroke-linecap="round"/><circle cx="14" cy="-2" r="4" fill="#FFD43B"/>`)}</g>${label("Yay!", "violet")}`; } },
    thanks: { label: "Thank you", draw: () => `<g>${body(F.closedEyes + F.smile + F.blush)}${sway(4, "1.6s")}</g>
      <g transform="translate(150 70)">${float(heart(1.2, "#FF4F7E"), 26, 2, 0)}</g>${sparkle(42, 56, 1, "#FFD43B", .3)}${sparkle(160, 120, .7, "#7FD3FF", .8)}
      ${label("Thank you!", "pink")}` },
    ok: { label: "On it", draw: () => `<g>${body(F.eyes + F.smirk)}</g>
      <g transform="translate(140 52)">${prop(`<circle r="20" cx="20" cy="20" fill="#22B573" stroke="#fff" stroke-width="3.5"/>`)}<path d="M10.5 20.5l6.5 6.5 13-14" stroke="#fff" stroke-width="4.4" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="32" stroke-dashoffset="32"><animate attributeName="stroke-dashoffset" values="32;0;0" keyTimes="0;.35;1" dur="1.6s" repeatCount="indefinite"/></path></g>
      ${label("On it!", "green")}` },
    wow: { label: "Wow", draw: () => `${around(100, 150, body(F.wowEyes + F.oMouth), `<animateTransform attributeName="transform" type="scale" values="1;1.06;1" dur=".8s" repeatCount="indefinite"/>`)}
      <g stroke="#FFB531" stroke-width="3.4" stroke-linecap="round">${blinkIn(`<path d="M34 46l-10-8M28 70H14M44 30l-4-12"/>`, .8)}${blinkIn(`<path d="M166 46l10-8M172 70h14M156 30l4-12"/>`, .8, .2)}</g>
      ${label("WOW", "red")}` },
    sad: { label: "Oh no", draw: () => `<g>${body(F.sadEyes + F.frown + `<path d="M86.5 98q-3.4 5.4 0 8.6 3.4-3.2 0-8.6z" fill="#5CC8FF" stroke="#fff" stroke-width="1"><animateTransform attributeName="transform" type="translate" values="0 0;0 18" dur="1.4s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;1;0" keyTimes="0;.6;1" dur="1.4s" repeatCount="indefinite"/></path>`)}</g>
      <g transform="translate(146 40)">${prop(`<path d="M6 22a10 10 0 0 1 2-19.6A12 12 0 0 1 31 6a8 8 0 0 1 1 16z" fill="#C9D6E8" stroke="#fff" stroke-width="3" paint-order="stroke"/>`)}<g stroke="#5CC8FF" stroke-width="2.4" stroke-linecap="round">${blinkIn(`<path d="M10 28l-2 6M20 28l-2 6M29 28l-2 6"/>`, .9)}</g></g>
      ${label("Oh no", "slate")}` },
    think: { label: "Hmm", draw: () => `<g>${body(F.upEyes + F.flat)}${sway(2, "3s")}</g>
      ${[0, 1, 2].map((i) => `<circle cx="${136 + i * 13}" cy="${60 - i * 10}" r="${3.2 + i * 1.4}" fill="#fff" stroke="#B8C4D6" stroke-width="2"><animate attributeName="opacity" values=".25;1;.25" dur="1.2s" begin="${i * .25}s" repeatCount="indefinite"/></circle>`).join("")}
      <g transform="translate(150 16)">${prop(`<rect width="38" height="24" rx="12" fill="#fff" stroke="#B8C4D6" stroke-width="2"/>`)}<text x="19" y="17" text-anchor="middle" font-family="Segoe UI, Arial" font-weight="900" font-size="15" fill="#55657F">?</text></g>
      ${label("Hmm…", "slate")}` },
    afk: { label: "AFK", draw: () => `<g>${body(F.closedEyes + F.flat)}<animateTransform attributeName="transform" type="translate" values="0 0;0 2.5;0 0" dur="2.4s" repeatCount="indefinite"/></g>
      <g font-family="Segoe UI Variable Display, Segoe UI, Arial" font-weight="900" fill="#7A63F0" stroke="#fff" stroke-width="3.5" paint-order="stroke"><text x="138" y="72" font-size="18">z<animate attributeName="y" values="72;42" dur="2s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;1;0" dur="2s" repeatCount="indefinite"/></text><text x="154" y="62" font-size="26">Z<animate attributeName="y" values="64;26" dur="2s" begin=".8s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;1;0" dur="2s" begin=".8s" repeatCount="indefinite"/></text></g>
      <g transform="translate(28 40)">${prop(`<path d="M20 4a16 16 0 1 0 14 22A13 13 0 0 1 20 4z" fill="#FFD43B" stroke="#fff" stroke-width="3" paint-order="stroke"/>`)}</g>
      ${label("AFK", "violet")}` },
    lunch: { label: "Lunch", draw: () => `<g>${body(F.happyEyes + F.smile + F.blush)}${bounce(2, "1.6s")}</g>
      <g transform="translate(140 98)">${prop(`<path d="M0 0h32v19a11 11 0 0 1-11 11H11A11 11 0 0 1 0 19z" fill="#fff" stroke="#fff" stroke-width="3"/><path d="M0 0h32v19a11 11 0 0 1-11 11H11A11 11 0 0 1 0 19z" fill="#FFF4E0" stroke="#E08A00" stroke-width="2.4"/><path d="M32 5h4a6.5 6.5 0 0 1 0 13h-4" fill="none" stroke="#E08A00" stroke-width="2.6"/><path d="M3 6h26" stroke="#8B5A2B" stroke-width="5" stroke-linecap="round" opacity=".55"/>`)}${[7, 16, 25].map((x, i) => `<path d="M${x} -4q-4-6 0-12t0-12" stroke="#C8A27A" stroke-width="2.6" fill="none" stroke-linecap="round"><animate attributeName="opacity" values="0;.9;0" dur="1.6s" begin="${i * .4}s" repeatCount="indefinite"/><animateTransform attributeName="transform" type="translate" values="0 4;0 -7" dur="1.6s" begin="${i * .4}s" repeatCount="indefinite"/></path>`).join("")}</g>
      ${label("Lunch", "amber")}` },
    welcome: { label: "Welcome", draw: () => `<g>${body(sparkle(100, 92, .9, "#FFD43B"), `<path fill="#0A3166" d="${DOOR_D}"/><path fill="#FFE8A3" opacity=".55" d="M410 772V612a102 102 0 0 1 204 0V772Z"/>${around(382, 0, `<path fill="url(#gdoor)" d="${DOOR_D}"/><circle cx="604" cy="690" r="14" fill="#1A78D2"/>`, `<animateTransform attributeName="transform" type="scale" values="1 1;.14 1;.14 1;1 1" keyTimes="0;.35;.7;1" dur="2.4s" repeatCount="indefinite" calcMode="spline" keySplines=".5 0 .3 1;0 0 1 1;.5 0 .3 1"/>`)}`)}</g>
      ${sparkle(34, 50, 1, "#7FD3FF", .2)}${sparkle(166, 46, .8, "#FFD43B", .7)}${label("Welcome!")}` },
    // ---- new in v2.5 ----
    fire: { label: "On fire", draw: () => `<g>${body(F.happyEyes + F.grin)}${bounce(4, ".7s")}</g>
      <g transform="translate(144 46)">${pulse(18, 40, prop(`<path d="M18 0c4 10 18 16 18 30a18 18 0 0 1-36 0c0-8 5-12 8-16 1 6 4 8 6 8-2-8 0-16 4-22z" fill="#FF7A1A" stroke="#fff" stroke-width="3" paint-order="stroke"/><path d="M18 22c2 6 9 9 9 16a9 9 0 0 1-18 0c0-5 4-8 6-11 0 3 1 4 3 4-1-4-1-6 0-9z" fill="#FFD43B"/>`), .92, 1.06, ".6s")}</g>
      ${label("On fire!", "amber")}` },
    brb: { label: "BRB", draw: () => `<g>${body(F.eyes + F.smile)}</g>
      <g transform="translate(140 50)">${prop(`<circle cx="20" cy="20" r="20" fill="#fff" stroke="#fff" stroke-width="3"/><circle cx="20" cy="20" r="17" fill="#EEF6FF" stroke="#1F84D9" stroke-width="2.6"/>`)}<path d="M20 20V9" stroke="#0B2F5E" stroke-width="2.6" stroke-linecap="round"><animateTransform attributeName="transform" type="rotate" values="0 20 20;360 20 20" dur="3s" repeatCount="indefinite"/></path><path d="M20 20h7" stroke="#0B2F5E" stroke-width="2.6" stroke-linecap="round"/><circle cx="20" cy="20" r="2" fill="#0B2F5E"/></g>
      ${label("BRB", "teal")}` },
    congrats: { label: "Congrats", draw: () => `<g>${body(F.happyEyes + F.grin + F.blush)}${bounce(5, ".7s")}</g>
      <g transform="translate(142 56)">${pulse(18, 30, prop(`<path d="M6 0h24v10a12 12 0 0 1-24 0z" fill="#FFC83D" stroke="#fff" stroke-width="3" paint-order="stroke"/><path d="M6 4H0a6 6 0 0 0 7 9M30 4h6a6 6 0 0 1-7 9" fill="none" stroke="#E0A000" stroke-width="2.4"/><path d="M15 21h6v8h5v5H10v-5h5z" fill="#E0A000"/>`), .9, 1.08, ".9s")}</g>
      ${sparkle(36, 50, 1.1, "#FFD43B")}${sparkle(170, 40, .7, "#FF6F96", .5)}${label("Congrats!", "amber")}` },
    idea: { label: "Idea", draw: () => `<g>${body(F.upEyes + F.oMouth)}</g>
      <g transform="translate(142 22)">${prop(`<path d="M18 0a17 17 0 0 1 10 30.8V38H8v-7.2A17 17 0 0 1 18 0z" fill="#FFE066" stroke="#fff" stroke-width="3" paint-order="stroke"/><rect x="9" y="39" width="18" height="7" rx="2.5" fill="#8394AD"/>`)}<path d="M13 22l5 5 5-5" fill="none" stroke="#E0A000" stroke-width="2"/><g stroke="#FFB531" stroke-width="3" stroke-linecap="round">${blinkIn(`<path d="M-6 14h-6M42 14h6M2-4l-5-5M34-4l5-5"/>`, .9)}</g></g>
      ${label("Idea!", "teal")}` },
  };

  const strip = (svg) => svg.replace(/<animate[^>]*\/>/g, "").replace(/<animate[^>]*>[\s\S]*?<\/animate>/g, "").replace(/<animateTransform[^>]*\/>/g, "");
  function svg(id, animated = true) {
    const d = DEF[id]; if (!d) return "";
    const s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">${DEFS}${d.draw()}</svg>`;
    // still image: also drop the fade-in start state used by floating props
    return animated ? s : strip(s).replace(/<g opacity="0">/g, "<g>");
  }
  const cache = new Map();
  function dataUrl(id, animated = true) {
    const k = id + (animated ? "" : ":s");
    if (!cache.has(k)) cache.set(k, "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg(id, animated)));
    return cache.get(k);
  }
  const lite = () => document.documentElement.classList.contains("lite");

  // ---------- my stickers (Supabase storage "stickers/<user id>/…") ----------
  let mine = null;
  async function listMine(force) {
    if (mine && !force) return mine;
    if (!S.sb) return [];
    const { data, error } = await S.sb.storage.from("stickers").list(S.me.id, { limit: 200, sortBy: { column: "created_at", order: "desc" } });
    if (error) { mine = []; return mine; }
    mine = (data || []).filter((f) => /\.(webp|png)$/i.test(f.name)).map((f) => {
      const path = `${S.me.id}/${f.name}`;
      return { path, url: S.sb.storage.from("stickers").getPublicUrl(path).data.publicUrl };
    });
    return mine;
  }
  async function removeMine(path) {
    await S.sb.storage.from("stickers").remove([path]);
    mine = (mine || []).filter((x) => x.path !== path);
  }

  // ============================================================
  // STICKER MAKER
  // ============================================================
  function openMaker(onDone) {
    let img = null, W = 0, H = 0, orig = null, mask = null, tool = "erase", size = 24, outline = true, tol = 38, history = [];
    const body = `<div class="sm">
      <div class="sm-stage" id="smStage">
        <div class="sm-drop" id="smDrop"><b>Choose a picture</b><span>PNG or JPG. A plain background works best — it's removed for you.</span><button class="btn primary" type="button" id="smPick">Choose picture</button></div>
        <canvas id="smCanvas" class="hidden"></canvas>
      </div>
      <div class="sm-tools">
        <div class="field"><label>Background</label>
          <button class="btn" type="button" id="smAuto" disabled>Remove background</button>
          <span class="help">Click a spot with the Magic tool to remove that colour too.</span></div>
        <div class="field"><label for="smTol">Strength</label><input type="range" id="smTol" min="5" max="90" value="${tol}" aria-label="Background removal strength"></div>
        <div class="field"><label>Tool</label>
          <div class="seg-row" role="radiogroup">
            <button type="button" class="seg-b on" data-tool="erase">Erase</button>
            <button type="button" class="seg-b" data-tool="restore">Restore</button>
            <button type="button" class="seg-b" data-tool="magic">Magic</button></div></div>
        <div class="field"><label for="smSize">Brush size</label><input type="range" id="smSize" min="4" max="80" value="${size}" aria-label="Brush size"></div>
        <label class="sm-check"><input type="checkbox" id="smOutline" checked> White sticker outline</label>
        <div class="sm-row"><button class="btn subtle sm" type="button" id="smUndo" disabled>Undo</button><button class="btn subtle sm" type="button" id="smNew" disabled>Other picture</button></div>
        <div class="sm-prev"><span>Preview</span><img id="smPrev" alt="Sticker preview" width="96" height="96"></div>
      </div>
      <input type="file" id="smFile" accept="image/png,image/jpeg,image/webp" hidden>
    </div>`;
    openModal({
      title: "Make a sticker", wide: true, body,
      actions: [{ label: "Cancel" }, { label: "Save sticker", kind: "primary", onClick: async (close, m) => {
        if (!img) { toast("Choose a picture first."); return false; }
        try {
          const blob = await exportSticker();
          const path = `${S.me.id}/${Date.now()}.webp`;
          const { error } = await S.sb.storage.from("stickers").upload(path, blob, { contentType: "image/webp", cacheControl: "31536000" });
          if (error) throw new Error(/bucket/i.test(error.message) ? "Stickers aren't set up yet — ask your admin to run supabase/v2.4-stickers.sql." : error.message);
          const url = S.sb.storage.from("stickers").getPublicUrl(path).data.publicUrl;
          (mine = mine || []).unshift({ path, url });
          toast("Sticker saved");
          onDone?.({ path, url });
        } catch (e) { toast(e.message || "Couldn't save the sticker", { error: true }); return false; }
      } }],
      onMount: (m) => {
        const cv = m.querySelector("#smCanvas"), ctx = cv.getContext("2d", { willReadFrequently: true });
        const file = m.querySelector("#smFile");
        const pick = () => file.click();
        m.querySelector("#smPick").onclick = pick;
        m.querySelector("#smNew").onclick = pick;
        const stage = m.querySelector("#smStage");
        stage.addEventListener("dragover", (e) => e.preventDefault());
        stage.addEventListener("drop", (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) load(f); });
        file.onchange = () => { if (file.files[0]) load(file.files[0]); file.value = ""; };

        async function load(f) {
          if (!/^image\//.test(f.type)) return toast("That isn't a picture.", { error: true });
          const bmp = await createImageBitmap(f);
          const sc = Math.min(1, 640 / Math.max(bmp.width, bmp.height));
          W = Math.round(bmp.width * sc); H = Math.round(bmp.height * sc);
          cv.width = W; cv.height = H;
          ctx.clearRect(0, 0, W, H); ctx.drawImage(bmp, 0, 0, W, H);
          orig = ctx.getImageData(0, 0, W, H);
          mask = new Uint8ClampedArray(W * H);
          let hasAlpha = false;
          for (let i = 0; i < W * H; i++) { mask[i] = orig.data[i * 4 + 3]; if (mask[i] < 250) hasAlpha = true; }
          img = true; history = [];
          m.querySelector("#smDrop").classList.add("hidden"); cv.classList.remove("hidden");
          ["#smAuto", "#smNew"].forEach((s) => (m.querySelector(s).disabled = false));
          if (!hasAlpha) autoCut(); else paint();
        }
        function snap() { history.push(mask.slice()); if (history.length > 20) history.shift(); m.querySelector("#smUndo").disabled = false; }
        m.querySelector("#smUndo").onclick = () => { if (history.length) { mask = history.pop(); paint(); } m.querySelector("#smUndo").disabled = !history.length; };

        const px = (i) => [orig.data[i * 4], orig.data[i * 4 + 1], orig.data[i * 4 + 2]];
        const dist = (a, b) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
        // flood fill from seed pixels, removing everything connected and close to `ref`
        function flood(seeds, ref, t) {
          const seen = new Uint8Array(W * H), q = new Int32Array(W * H); let h = 0, n = 0;
          for (const s of seeds) if (!seen[s] && dist(px(s), ref) <= t) { seen[s] = 1; q[n++] = s; }
          while (h < n) {
            const i = q[h++]; mask[i] = 0;
            const x = i % W, y = (i / W) | 0;
            const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
            for (const j of nb) if (j >= 0 && !seen[j]) { seen[j] = 1; if (dist(px(j), ref) <= t) q[n++] = j; }
          }
        }
        function autoCut() {
          snap();
          tol = +m.querySelector("#smTol").value;
          // background colour = the most common colour along the edges
          const border = [];
          for (let x = 0; x < W; x++) border.push(x, (H - 1) * W + x);
          for (let y = 0; y < H; y++) border.push(y * W, y * W + W - 1);
          const buckets = new Map();
          border.forEach((i) => { const c = px(i), k = (c[0] >> 4) + "," + (c[1] >> 4) + "," + (c[2] >> 4); buckets.set(k, (buckets.get(k) || 0) + 1); });
          const top = [...buckets.entries()].sort((a, b) => b[1] - a[1])[0][0].split(",").map((v) => (+v << 4) + 8);
          flood(border, top, tol * 1.6);
          soften(); paint();
        }
        function soften() { // 1-px feather so edges don't look jagged
          const out = mask.slice();
          for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
            const i = y * W + x; if (!mask[i]) continue;
            const s = mask[i - 1] + mask[i + 1] + mask[i - W] + mask[i + W];
            if (s < 1020) out[i] = Math.min(mask[i], (mask[i] * 2 + s / 2) / 4 + 30);
          }
          mask = out;
        }
        m.querySelector("#smAuto").onclick = autoCut;
        m.querySelector("#smTol").onchange = () => { if (img && history.length) { mask = history[history.length - 1].slice(); history.pop(); autoCut(); } };

        function paint() {
          const d = ctx.createImageData(W, H);
          for (let i = 0; i < W * H; i++) { d.data[i * 4] = orig.data[i * 4]; d.data[i * 4 + 1] = orig.data[i * 4 + 1]; d.data[i * 4 + 2] = orig.data[i * 4 + 2]; d.data[i * 4 + 3] = Math.min(mask[i], orig.data[i * 4 + 3]); }
          ctx.putImageData(d, 0, 0);
          clearTimeout(paint.t); paint.t = setTimeout(async () => { const b = await exportSticker(); const u = URL.createObjectURL(b); const p = m.querySelector("#smPrev"); if (p.src) URL.revokeObjectURL(p.src); p.src = u; }, 150);
        }
        // brush
        m.querySelectorAll("[data-tool]").forEach((b) => b.onclick = () => { tool = b.dataset.tool; m.querySelectorAll("[data-tool]").forEach((x) => x.classList.toggle("on", x === b)); });
        m.querySelector("#smSize").oninput = (e) => (size = +e.target.value);
        m.querySelector("#smOutline").onchange = (e) => { outline = e.target.checked; if (img) paint(); };
        let down = false;
        const at = (e) => { const r = cv.getBoundingClientRect(); return [Math.round((e.clientX - r.left) * W / r.width), Math.round((e.clientY - r.top) * H / r.height)]; };
        const brush = (e) => {
          const [cx, cy] = at(e), rad = size * W / cv.getBoundingClientRect().width / 2;
          for (let y = Math.max(0, cy - rad | 0); y < Math.min(H, cy + rad + 1); y++) for (let x = Math.max(0, cx - rad | 0); x < Math.min(W, cx + rad + 1); x++)
            if ((x - cx) ** 2 + (y - cy) ** 2 <= rad * rad) mask[y * W + x] = tool === "erase" ? 0 : 255;
          paint();
        };
        cv.addEventListener("pointerdown", (e) => {
          if (!img) return; snap();
          if (tool === "magic") { const [x, y] = at(e); const i = y * W + x; flood([i], px(i), +m.querySelector("#smTol").value * 1.6); soften(); paint(); return; }
          down = true; cv.setPointerCapture(e.pointerId); brush(e);
        });
        cv.addEventListener("pointermove", (e) => { if (down) brush(e); });
        cv.addEventListener("pointerup", () => (down = false));

        async function exportSticker() {
          // crop to what's left, add the white outline, fit into 512 × 512
          let x0 = W, y0 = H, x1 = 0, y1 = 0;
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mask[y * W + x] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
          if (x1 < x0) { x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1; }
          const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
          const pad = outline ? 18 : 6, scale = Math.min((512 - pad * 2) / cw, (512 - pad * 2) / ch);
          const out = document.createElement("canvas"); out.width = out.height = 512;
          const o = out.getContext("2d");
          const cut = document.createElement("canvas"); cut.width = cw; cut.height = ch;
          cut.getContext("2d").drawImage(cv, x0, y0, cw, ch, 0, 0, cw, ch);
          const dw = cw * scale, dh = ch * scale, dx = (512 - dw) / 2, dy = (512 - dh) / 2;
          if (outline) {
            const sil = document.createElement("canvas"); sil.width = cw; sil.height = ch;
            const s = sil.getContext("2d"); s.drawImage(cut, 0, 0); s.globalCompositeOperation = "source-in"; s.fillStyle = "#fff"; s.fillRect(0, 0, cw, ch);
            o.shadowColor = "rgba(0,0,0,.18)"; o.shadowBlur = 6;
            for (let a = 0; a < 360; a += 20) { const r = 9; o.drawImage(sil, dx + Math.cos(a * Math.PI / 180) * r, dy + Math.sin(a * Math.PI / 180) * r, dw, dh); }
            o.shadowColor = "transparent";
          }
          o.drawImage(cut, dx, dy, dw, dh);
          return new Promise((r) => out.toBlob(r, "image/webp", 0.9));
        }
      },
    });
  }

  window.TSStickers = {
    builtins: () => Object.entries(DEF).map(([id, d]) => ({ id, label: d.label })),
    svg, dataUrl, lite, listMine, removeMine, openMaker,
    srcFor(a) { if (a.builtin) return dataUrl(a.builtin, !lite()); return a.url && /^https:\/\//.test(a.url) ? a.url : ""; },
  };
})();
