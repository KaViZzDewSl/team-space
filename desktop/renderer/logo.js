// The app mark as inline SVG: a chat bubble with three dots.
(function () {
  const PATHS = `<g transform="translate(600 600) scale(1.45) translate(-507 -560)"><path class="l l1" fill="#6E56CF" d="M332 292H692a80 80 0 0 1 80 80V692a80 80 0 0 1-80 80H392L262 846c-11 9-24 4-21-10l11-66V372a80 80 0 0 1 80-80Z"/><circle class="l" fill="#fff" cx="402" cy="532" r="40"/><circle class="l" fill="#fff" cx="512" cy="532" r="40"/><circle class="l knob" fill="#fff" cx="622" cy="532" r="40"/></g>`;
  window.TSLogo = (size = 24, animated = false) =>
    `<svg class="ts-logo${animated ? " anim" : ""}" width="${size}" height="${size}" viewBox="150 150 900 900" role="img" aria-label="Team Space">${PATHS}</svg>`;

  // ---- app mark (1024 grid) ----
  const MARK = `<path class="k k1" fill="#8E7BE8" d="M332 292H692a80 80 0 0 1 80 80V692a80 80 0 0 1-80 80H392L262 846c-11 9-24 4-21-10l11-66V372a80 80 0 0 1 80-80Z"/><circle class="k" fill="#fff" cx="402" cy="532" r="40"/><circle class="k" fill="#fff" cx="512" cy="532" r="40"/><circle class="k kknob" fill="#fff" cx="622" cy="532" r="40"/>`;
  let gid = 0;
  window.TSMark = (size = 24, opts = {}) => {
    const id = "tsm" + (++gid);
    const tile = opts.bg
      ? `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a2f7a"/><stop offset="1" stop-color="#1b1640"/></linearGradient></defs>
         <rect class="k-tile" width="1024" height="1024" rx="232" fill="url(#${id})"/>
         <rect x="6" y="6" width="1012" height="1012" rx="227" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="12"/>`
      : "";
    // without the tile, crop to the bubble so it fills its box
    const vb = opts.bg ? "0 0 1024 1024" : "222 252 580 620";
    // mono: a white bubble with the dots in the frame colour, for watermarks
    const art = opts.mono ? MARK.replace(/#fff/g, "var(--frame, #4a3f8f)").replace("#8E7BE8", "#fff") : MARK;
    // on the tile: centre the bubble optically (it carries more weight at the bottom) and grow it 10%
    const body = opts.bg ? `<g transform="translate(512 528) scale(1.1) translate(-507 -560)">${art}</g>` : art;
    return `<svg class="ts-mark${opts.anim ? " anim" : ""}" width="${size}" height="${size}" viewBox="${vb}" role="img" aria-label="Team Space">${tile}${body}</svg>`;
  };

  document.querySelectorAll("[data-logo]").forEach((el) => { el.outerHTML = window.TSLogo(+el.dataset.logo || 24, el.hasAttribute("data-anim")); });
  document.querySelectorAll("[data-mark]").forEach((el) => {
    el.outerHTML = window.TSMark(+el.dataset.mark || 24, { bg: el.hasAttribute("data-bg"), anim: el.hasAttribute("data-anim") });
  });
})();
