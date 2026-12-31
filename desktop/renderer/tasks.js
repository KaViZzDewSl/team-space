// ============================================================
// Tasks: who does what by when. You see tasks you made or were given
// (admins see all). Ticking one is instant and rolls back if saving fails.
// ============================================================
const TK = { list: [], tab: ls.get("taskTab", "mine"), who: null, showDone: false, loaded: false };

async function loadTasks() {
  const since = new Date(Date.now() - 14 * 864e5).toISOString();
  const { data, error } = await S.sb.from("tasks").select("*").or(`status.neq.done,done_at.gte.${since}`).order("created_at", { ascending: false }).limit(500);
  TK.err = error ? niceError(error) : null; TK.loaded = true;
  if (error) return tasksChanged();
  TK.list = data || [];
  tasksChanged();
}
function onTaskChange({ eventType, new: n, old }) {
  if (eventType === "DELETE") TK.list = TK.list.filter((t) => t.id !== old.id);
  else if (n?.id) {
    const i = TK.list.findIndex((t) => t.id === n.id), was = TK.list[i];
    i >= 0 ? TK.list.splice(i, 1, n) : TK.list.unshift(n);
    if (n.assignee === S.me.id && n.created_by !== S.me.id && was?.assignee !== S.me.id && n.status !== "done") {
      TSSound.play("mention");
      pushActivity({ kind: "task", uid: n.created_by, title: `${nameOf(n.created_by)} gave you a task`, text: n.title, view: { type: "tasks" } });
      notify(`Task from ${nameOf(n.created_by)}`, n.title, { type: "tasks" });
    }
    if (n.created_by === S.me.id && n.assignee !== S.me.id && n.status === "done" && was && was.status !== "done")
      pushActivity({ kind: "task", uid: n.assignee, title: `${firstName(n.assignee)} finished a task`, text: n.title, view: { type: "tasks" } });
  }
  tasksChanged();
}
function tasksChanged() { renderBadges(); if (S.view.type === "tasks") renderTasks(); else if (S.view.type === "activity") renderTodayTasks(); }
const isMine = (t) => t.assignee === S.me?.id;
const overdue = (t) => t.status !== "done" && t.due_on && t.due_on < dayKey();
const tasksDue = () => TK.list.filter((t) => isMine(t) && t.status !== "done" && t.due_on && t.due_on <= dayKey()).length;
const byDue = (a, b) => (b.urgent - a.urgent) || String(a.due_on || "9").localeCompare(String(b.due_on || "9")) || (a.created_at < b.created_at ? 1 : -1);

function taskRow(t, who = true) {
  const other = t.assignee !== S.me.id;
  return `<div class="tk ${t.status}" data-task="${t.id}"><button class="tk-c" type="button" role="checkbox" aria-checked="${t.status === "done"}" aria-label="${t.status === "done" ? "Not done yet" : "Mark as done"}: ${esc(t.title)}"><svg viewBox="0 0 16 16" width="16" height="16"><path d="m3.800 8.300 2.800 2.800 5.600-6" pathLength="1"/></svg></button>
    <button class="tk-m" type="button" data-edit><b>${esc(t.title)}</b>${t.status === "doing" ? `<small class="doing">In progress</small>` : ""}${!other && t.created_by !== S.me.id ? `<small>From ${esc(firstName(t.created_by))}</small>` : ""}</button>
    ${t.urgent && t.status !== "done" ? `<span class="tk-u">Urgent</span>` : ""}${t.due_on ? `<span class="tk-d ${overdue(t) ? "late" : ""}">${esc(shortDay(t.due_on + "T12:00"))}</span>` : ""}${who && other ? avatar(t.assignee, 24, { title: true }) : ""}</div>`;
}
function bindTasks(el) {
  el.querySelectorAll("[data-task]").forEach((r) => {
    const t = () => TK.list.find((x) => String(x.id) === r.dataset.task);
    r.querySelector(".tk-c").addEventListener("click", () => t() && setTask(t(), t().status === "done" ? "todo" : "done", r));
    r.querySelector("[data-edit]").addEventListener("click", () => t() && editTask(t()));
  });
}
async function setTask(t, status, row) {
  const before = { status: t.status, done_at: t.done_at };
  const patch = { status, done_at: status === "done" ? new Date().toISOString() : null, updated_at: new Date().toISOString() };
  Object.assign(t, patch);
  if (row) { row.className = "tk " + status; row.querySelector(".tk-c").setAttribute("aria-checked", status === "done"); }
  if (status === "done") TSSound.play("sent");
  const { error } = await S.sb.from("tasks").update(patch).eq("id", t.id);
  if (error) { Object.assign(t, before); toast("Couldn't save that: " + niceError(error), { error: true }); return tasksChanged(); }
  // let the tick finish drawing before the row moves to Done
  setTimeout(tasksChanged, 420);
}

VIEWS.tasks = () => {
  const el = $("#v-tasks");
  if (!el.querySelector(".tks")) {
    el.innerHTML = `<div class="page"><div class="tks"><header class="td-head"><div><h1>Tasks</h1></div><div class="tabs" role="tablist" id="tkTabs"></div></header>
      <form class="tk-new" id="tkNew"><input id="tkT" maxlength="200" autocomplete="off" aria-label="New task" placeholder="Add a task and press Enter"><button class="chipb" type="button" id="tkWho"></button><input class="chipb" type="date" id="tkDue" aria-label="Due day" title="Due day"><button class="btn primary" type="submit">Add</button></form>
      <div id="tkList"></div></div></div>`;
    $("#tkNew").addEventListener("submit", async (e) => {
      e.preventDefault();
      const title = $("#tkT").value.trim(); if (!title) return $("#tkT").focus();
      if (await addTask({ title, assignee: TK.who || S.me.id, due_on: $("#tkDue").value || null })) { $("#tkT").value = ""; $("#tkT").focus(); }
    });
    $("#tkWho").addEventListener("click", (e) => openMenu(e.currentTarget, [S.me.id, ...[...S.profiles.values()].filter((p) => p.id !== S.me.id && p.is_active !== false).map((p) => p.id).sort((a, b) => nameOf(a).localeCompare(nameOf(b)))]
      .map((u) => ({ iconHtml: avatar(u, 20), label: u === S.me.id ? "Me" : nameOf(u), checked: (TK.who || S.me.id) === u, onClick: () => { TK.who = u; renderTasks(); $("#tkT").focus(); } })), { alignRight: true }));
  }
  renderTasks();
};
function renderTasks() {
  if (!$("#tkList") || !S.me) return;
  const who = TK.who || S.me.id;
  paint($("#tkWho"), `${avatar(who, 20)}<span>${who === S.me.id ? "For me" : "For " + esc(firstName(who))}</span>`);
  const TABS = [["mine", "Mine", (t) => isMine(t)], ["given", "Given by me", (t) => t.created_by === S.me.id && !isMine(t)], ...(S.me.admin ? [["all", "Everyone", () => true]] : [])];
  if (!TABS.some(([k]) => k === TK.tab)) TK.tab = "mine";
  paint($("#tkTabs"), TABS.map(([k, l, f]) => { const n = TK.list.filter((t) => f(t) && t.status !== "done").length; return `<button type="button" role="tab" aria-selected="${TK.tab === k}" class="${TK.tab === k ? "on" : ""}" data-tk="${k}">${l}${n ? ` <i>${n}</i>` : ""}</button>`; }).join(""),
    (el) => el.querySelectorAll("[data-tk]").forEach((b) => b.addEventListener("click", () => { TK.tab = b.dataset.tk; ls.set("taskTab", TK.tab); renderTasks(); })));
  const list = TK.list.filter(TABS.find(([k]) => k === TK.tab)[2]);
  const open = list.filter((t) => t.status !== "done").sort(byDue), done = list.filter((t) => t.status === "done").sort((a, b) => (a.done_at < b.done_at ? 1 : -1));
  const today = dayKey(), week = dayKey(Date.now() + 6 * 864e5);
  const G = [["Overdue", overdue], ["Today", (t) => t.due_on === today], ["Next 7 days", (t) => t.due_on > today && t.due_on <= week], ["Later", (t) => t.due_on > week], ["No date", (t) => !t.due_on]];
  const html = TK.err ? `<p class="quiet">${esc(TK.err)}</p>` : !TK.loaded ? `<div class="sk-list"><span></span><span></span><span></span></div>` :
    (G.map(([l, f]) => { const g = open.filter(f); return g.length ? `<section class="tk-g"><h2 class="${l === "Overdue" ? "late" : ""}">${l}</h2>${g.map((t) => taskRow(t, TK.tab !== "mine")).join("")}</section>` : ""; }).join("")
      || `<p class="quiet">${TK.tab === "given" ? "You haven't given anyone a task. Pick a person above and add one." : "Nothing to do here. Add a task above, or turn a message into one from its menu."}</p>`)
    + (done.length ? `<section class="tk-g"><button class="lnk" type="button" id="tkDone">${TK.showDone ? "Hide" : "Show"} ${done.length} done in the last two weeks</button>${TK.showDone ? done.map((t) => taskRow(t, TK.tab !== "mine")).join("") : ""}</section>` : "");
  paint($("#tkList"), html, (el) => { bindTasks(el); el.querySelector("#tkDone")?.addEventListener("click", () => { TK.showDone = !TK.showDone; renderTasks(); }); });
}
function renderTodayTasks() {
  const box = $("#tdTaskList"); if (!box || !S.me) return;
  const list = TK.list.filter((t) => isMine(t) && (t.status !== "done" || (t.done_at && Date.now() - Date.parse(t.done_at) < 1500))).sort(byDue).slice(0, 6);
  paint(box, list.length ? list.map((t) => taskRow(t, false)).join("") : `<p class="quiet">${TK.err ? esc(TK.err) : "No open tasks."}</p>`, bindTasks);
}
async function addTask(o) {
  if (!S.sb) { toast("You're offline.", { error: true }); return false; }
  const { data, error } = await S.sb.from("tasks").insert({ status: "todo", ...o, title: o.title.slice(0, 200), created_by: S.me.id }).select().single();
  if (error) { toast(niceError(error), { error: true, ms: 5000 }); return false; }
  if (data && !TK.list.some((t) => t.id === data.id)) TK.list.unshift(data);
  tasksChanged();
  if (o.assignee !== S.me.id) toast(`Task given to ${firstName(o.assignee)}`);
  return true;
}
/** Edit a task, or make one (pass { title, … } without an id). */
function editTask(t) {
  const isNew = !t.id;
  const ppl = [S.me.id, ...[...S.profiles.values()].filter((p) => p.id !== S.me.id && p.is_active !== false).map((p) => p.id).sort((a, b) => nameOf(a).localeCompare(nameOf(b)))];
  const can = isNew || t.created_by === S.me.id || S.me.admin;
  const who = t.assignee || S.me.id;
  if (!ppl.includes(who)) ppl.push(who);
  openModal({
    title: isNew ? "New task" : "Task",
    body: `<div class="field"><label for="etT">Task</label><input class="inp" id="etT" maxlength="200" value="${esc(t.title || "")}" ${isNew ? "autofocus" : ""}><span class="err" id="etE" role="alert"></span></div>
      <div class="field"><label for="etN">Notes</label><textarea class="inp" id="etN" rows="3" maxlength="4000">${esc(t.notes || "")}</textarea></div>
      <div class="f3"><div class="field"><label for="etW">For</label><select class="sel" id="etW">${ppl.map((u) => `<option value="${esc(u)}" ${u === who ? "selected" : ""}>${u === S.me.id ? "Me" : esc(nameOf(u))}</option>`).join("")}</select></div>
        <div class="field"><label for="etD">Due</label><input class="inp" type="date" id="etD" value="${esc(t.due_on || "")}"></div>
        <div class="field"><label for="etS">Status</label><select class="sel" id="etS">${[["todo", "To do"], ["doing", "In progress"], ["done", "Done"]].map(([k, l]) => `<option value="${k}" ${(t.status || "todo") === k ? "selected" : ""}>${l}</option>`).join("")}</select></div></div>
      <label class="ck"><input type="checkbox" id="etU" ${t.urgent ? "checked" : ""}> Urgent</label>
      ${isNew ? "" : `<p class="fine">Added by ${esc(t.created_by === S.me.id ? "you" : nameOf(t.created_by))}, ${esc(shortDay(t.created_at).toLowerCase())}</p>`}`,
    actions: [...(!isNew && can ? [{ label: "Delete", kind: "subtle danger-t", onClick: async () => {
      const { error } = await S.sb.from("tasks").delete().eq("id", t.id);
      if (error) { toast(niceError(error), { error: true }); return false; }
      TK.list = TK.list.filter((x) => x.id !== t.id); tasksChanged(); toast("Task deleted");
    } }] : []), { label: "Cancel" }, { label: isNew ? "Add task" : "Save", kind: "primary", onClick: async () => {
      const title = $("#etT").value.trim(); if (!title) { $("#etE").textContent = "Write what needs doing."; $("#etT").focus(); return false; }
      const status = $("#etS").value;
      const row = { title, notes: $("#etN").value.trim() || null, assignee: $("#etW").value, due_on: $("#etD").value || null, urgent: $("#etU").checked, status };
      row.done_at = status === "done" ? t.done_at || new Date().toISOString() : null;
      if (isNew) return addTask({ ...row, message_id: t.message_id || null });
      const { error } = await S.sb.from("tasks").update({ ...row, updated_at: new Date().toISOString() }).eq("id", t.id);
      if (error) { $("#etE").textContent = niceError(error); return false; }
      const cur = TK.list.find((x) => x.id === t.id); if (cur) Object.assign(cur, row); tasksChanged();
    } }],
    onMount: enterSubmits,
  });
}
