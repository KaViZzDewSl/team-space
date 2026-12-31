// ============================================================
// Team Space v5 — sign-in
// ============================================================
const $ = (id) => document.getElementById(id);
const pw = $("password"), email = $("email"), err = $("err"), btn = $("btn"), btnText = $("btnText"), splash = $("splash");
const emailErr = $("emailErr"), pwErr = $("pwErr"), caps = $("capsNote");

document.querySelectorAll("[data-icon]").forEach((el) => { el.innerHTML = window.ICON(el.dataset.icon, el.dataset.icon === "shield" ? 16 : 18); });

// ---- show / hide password ----
$("togglePw").addEventListener("click", () => {
  const show = pw.type === "password", at = pw.selectionStart;
  pw.type = show ? "text" : "password";
  $("togglePw").innerHTML = window.ICON(show ? "eyeOff" : "eye", 18);
  $("togglePw").setAttribute("aria-label", show ? "Hide password" : "Show password");
  pw.focus(); pw.setSelectionRange(at, at);
});

// ---- Caps Lock: the usual reason a correct password fails ----
const capsCheck = (e) => { if (e.getModifierState) caps.textContent = e.getModifierState("CapsLock") ? "Caps Lock is on" : ""; };
pw.addEventListener("keydown", capsCheck);
pw.addEventListener("keyup", capsCheck);
pw.addEventListener("blur", () => { caps.textContent = ""; });

// ---- inline field errors (say how to fix it, right under the field) ----
function fieldError(input, box, msg) {
  box.textContent = msg || "";
  if (msg) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
  input.closest(".fld").classList.toggle("bad", !!msg);
}
email.addEventListener("input", () => { fieldError(email, emailErr, ""); err.textContent = ""; });
pw.addEventListener("input", () => { fieldError(pw, pwErr, ""); err.textContent = ""; });

function busy(on) {
  btn.disabled = on;
  btn.classList.toggle("loading", on);
  btnText.textContent = on ? "Signing in…" : "Sign in";
}
function openWorkspace() {
  splash.innerHTML = `${window.TSMark(72)}<div class="sp-dots"><i></i><i></i><i></i></div>`;
  splash.classList.remove("out");
  setTimeout(() => window.dg.enter(), 200);   // let the cross-fade finish, then switch pages
}

// already signed in? go straight in
window.dg?.current?.().then((user) => { if (user) window.dg.enter(); }).catch(() => {});
window.dg?.appInfo?.().then((i) => { if (i?.version) $("ver").textContent = " · v" + i.version; }).catch(() => {});

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (btn.disabled) return;
  err.textContent = "";
  const em = email.value.trim();
  let first = null;
  if (!em) { fieldError(email, emailErr, "Enter your work email."); first = email; }
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { fieldError(email, emailErr, "That doesn't look like an email. Check for a missing @ or dot."); first = email; }
  if (!pw.value) { fieldError(pw, pwErr, "Enter your password."); first = first || pw; }
  if (first) return first.focus();

  busy(true);
  let res;
  try { res = await window.dg.login({ email: em, password: pw.value }); }
  catch { res = { ok: false, error: "fetch failed" }; }   // never leave the button spinning
  if (res?.ok) return openWorkspace();
  busy(false);
  const why = res?.error || "";
  if (why === "Invalid login credentials") {
    fieldError(pw, pwErr, "Wrong email or password. Check both and try again.");
    pw.focus(); pw.select();
  } else if (!why || /fetch|network|timeout|ENOTFOUND|ECONN/i.test(why)) {
    err.textContent = "Can't reach the server. Check your internet connection and try again.";
  } else if (/rate limit|too many/i.test(why)) {
    err.textContent = "Too many tries. Wait a minute, then sign in again.";
  } else err.textContent = why;
});
