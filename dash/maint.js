// MAINT screen: service schedule, open issues, history and mods.
// Truck data lives only on this device (localStorage). The repo ships a
// generic sample; import your private baseline JSON to replace it.

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmt = n => n == null ? "--" : Math.round(n).toLocaleString("en-US");
const KEY = "rl-maint-v1";

// Severe-duty defaults for a lifted, loaded, off-road 5.7 Hemi. Editable later.
const SCHEDULE = [
  { id: "oil",     name: "Engine oil + filter",       every: 5000,   match: /oil change|engine oil/i, why: "Severe duty: towing-level load, dust, short trips." },
  { id: "diff",    name: "Front + rear diff fluid",   every: 30000,  match: /diff/i, why: "Severe duty: water crossings, heavy load, big tires." },
  { id: "tcase",   name: "Transfer case fluid",       every: 30000,  match: /transfer/i, why: "Severe duty: frequent 4WD use." },
  { id: "brakeI",  name: "Brake inspection",          every: 15000,  match: /brake/i, why: "37s and a camper make the brakes work harder." },
  { id: "front",   name: "Ball joints, tie rods, CVs",every: 15000,  match: /ball joint|tie rod|cv/i, why: "Lift angles and 37s wear front-end parts faster." },
  { id: "air",     name: "Air filter (S&B) clean",    every: 15000,  match: /air filter|intake filter/i, why: "Dusty trail miles." },
  { id: "trans",   name: "Trans fluid + pan/filter",  every: 50000,  match: /trans(mission)? fluid/i, why: "Hot-running 8-speed on 37s. Filter is built into the pan." },
  { id: "belt",    name: "Serpentine belt",           every: 100000, match: /belt/i, why: "Inspect at every oil change; replace on schedule." },
  { id: "plugs",   name: "Spark plugs (16)",          every: 100000, match: /spark plug|plugs/i, why: "The Hemi runs two plugs per cylinder." },
  { id: "coolant", name: "Coolant",                   every: 100000, match: /coolant/i, why: "OAT coolant. Done with the water pump." },
];

const SAMPLE = {
  sample: true,
  vehicle: { year: 2016, make: "Ram", model: "1500 4x4", engine: "5.7 Hemi", odometer_mi_approx: 98000 },
  service_history: [
    { item: "Engine oil change", odometer_mi: 95000 },
    { item: "Brake pads", odometer_mi: 80000 },
    { item: "Front/rear differential fluid", odometer_mi: 60000 },
  ],
  open_issues: [{ item: "Sample: squeak from front suspension", due: "Next oil change" }],
  planned: [], deletes: [], mods: { sample: ["Import your baseline to see your truck here"] },
};

function load() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } }
function save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch {} }

// "113,893", 113893 or "113893 mi" all read as 113893.
const num = v => parseFloat(String(v ?? "").replace(/[^\d.]/g, "")) || 0;
function fromBaseline(b) {
  return {
    sample: !!b.sample,
    vehicle: b.vehicle || {},
    // The baseline can carry odometer_mi (exact) and odometer_mi_approx; an odometer only goes up, so take the higher.
    odo: Math.max(num(b.vehicle?.odometer_mi), num(b.vehicle?.odometer_mi_approx)),
    history: (b.service_history || []).map(h => ({ item: h.item, mi: h.odometer_mi ?? null, date: h.date || null, note: h.note || "", approx: !!h.approx })),
    issues: b.open_issues || [], planned: b.planned || [], deletes: b.deletes || [], mods: b.mods || {}, electrical: b.electrical || null,
  };
}
function lastDone(d, s) {
  const hits = d.history.filter(h => s.match.test(h.item) && h.mi != null);
  return hits.length ? Math.max(...hits.map(h => h.mi)) : null;
}
function status(d, s) {
  const last = lastDone(d, s);
  if (last == null) return { last, next: null, left: null, pct: 0, st: "unknown" };
  const next = last + s.every, left = next - d.odo, pct = Math.min(1.15, (d.odo - last) / s.every);
  const st = left < 0 ? "overdue" : (left <= s.every * 0.15 ? "soon" : "ok");
  return { last, next, left, pct, st };
}
const RANK = { overdue: 0, soon: 1, unknown: 2, ok: 3 };
const ST_LABEL = { overdue: "OVERDUE", soon: "DUE SOON", unknown: "NO RECORD", ok: "OK" };

export function initMaint({ root, say, chime }) {
  let d = load() || fromBaseline(SAMPLE); let tab = "schedule"; let selId = null;
  // Older builds read only odometer_mi_approx, so an exact odometer_mi in an imported baseline was ignored.
  if (!d.sample && num(d.vehicle?.odometer_mi) > d.odo) { d.odo = num(d.vehicle.odometer_mi); save(d); }

  root.innerHTML = `
    <div class="mt-left tile">
      <div class="dg-tabs mt-tabs" id="mtTabs"></div>
      <div class="mt-body" id="mtBody"></div>
    </div>
    <div class="mt-sum tile" id="mtSum"></div>
    <div class="mt-issues tile" id="mtIssues"></div>
    <div class="mt-detail tile" id="mtDetail"></div>
    <div class="mt-form" id="mtForm" hidden></div>
    <input type="file" id="mtFile" accept="application/json,.json" hidden>`;

  const tabs = [["schedule", "SCHEDULE"], ["history", "HISTORY"], ["mods", "MODS"]];
  const items = () => SCHEDULE.map(s => ({ s, ...status(d, s) })).sort((a, b) => RANK[a.st] - RANK[b.st] || (a.left ?? 1e9) - (b.left ?? 1e9));

  function renderTabs() {
    $("#mtTabs", root).innerHTML = tabs.map(([k, n]) => `<button data-tab="${k}" class="${k === tab ? "on" : ""}">${n}</button>`).join("");
    $$("#mtTabs button", root).forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); });
  }
  function renderBody() {
    const el = $("#mtBody", root);
    if (tab === "schedule") {
      el.innerHTML = items().map(({ s, last, next, left, pct, st }) => `
        <button class="mt-row ${st} ${selId === s.id ? "on" : ""}" data-id="${s.id}">
          <span class="mr-name">${esc(s.name)}</span>
          <span class="mr-st">${ST_LABEL[st]}</span>
          <span class="mr-bar"><b style="width:${Math.min(100, pct * 100)}%"></b></span>
          <span class="mr-meta">${last == null ? `EVERY ${fmt(s.every)} MI · LOG THE LAST ONE` : `LAST ${fmt(last)} · NEXT ${fmt(next)} · ${left < 0 ? fmt(-left) + " MI OVER" : fmt(left) + " MI LEFT"}`}</span>
        </button>`).join("");
      $$(".mt-row", el).forEach(b => b.onclick = () => { selId = b.dataset.id; render(); });
    } else if (tab === "history") {
      const h = [...d.history].sort((a, b) => (b.mi ?? -1) - (a.mi ?? -1));
      el.innerHTML = `<div class="mt-hist">${h.map(x => `<div class="mh"><span class="mh-mi">${x.mi == null ? "?" : (x.approx ? "~" : "") + fmt(x.mi)}</span><span class="mh-i">${esc(x.item)}${x.note ? `<small>${esc(x.note)}</small>` : ""}</span></div>`).join("")}</div>`;
    } else {
      const groups = Object.entries(d.mods || {});
      el.innerHTML = `<div class="mt-mods">${d.deletes?.length ? `<div class="mg"><span class="lbl">DELETES</span><div class="chips">${d.deletes.map(x => `<span class="chip warn">${esc(x.item)}</span>`).join("")}</div></div>` : ""}
        ${groups.map(([g, list]) => `<div class="mg"><span class="lbl">${esc(g.replace(/_/g, " "))}</span><div class="chips">${list.map(m => `<span class="chip">${esc(m)}</span>`).join("")}</div></div>`).join("")}</div>`;
    }
  }
  function renderSum() {
    const all = items(); const over = all.filter(i => i.st === "overdue").length, soon = all.filter(i => i.st === "soon").length;
    const v = d.vehicle || {};
    $("#mtSum", root).innerHTML = `
      <div class="dg-title"><span class="lbl">${esc([v.year, v.make, v.model].filter(Boolean).join(" ")) || "TRUCK"}</span><span class="state ${d.sample ? "bad" : ""}">${d.sample ? "SAMPLE DATA" : "YOUR BASELINE"}</span></div>
      <div class="ms-odo"><span class="lbl">ODOMETER</span><button id="mtOdo" class="ms-odo-v">${fmt(d.odo)}<small> MI ✎</small></button></div>
      <div class="ms-counts"><span class="${over ? "o" : ""}"><b>${over}</b> OVERDUE</span><span class="${soon ? "s" : ""}"><b>${soon}</b> DUE SOON</span><span class="${d.issues.length ? "s" : ""}"><b>${d.issues.length}</b> OPEN ISSUE${d.issues.length === 1 ? "" : "S"}</span></div>
      <div class="row ms-btns"><button class="dg-btn" id="mtLog">LOG SERVICE</button><button class="dg-btn" id="mtImport">IMPORT BASELINE</button><button class="dg-btn" id="mtExport">EXPORT</button></div>`;
    $("#mtOdo", root).onclick = editOdo; $("#mtLog", root).onclick = () => openForm(selId);
    $("#mtImport", root).onclick = () => $("#mtFile", root).click(); $("#mtExport", root).onclick = exportData;
  }
  function renderIssues() {
    const diffSoon = items().find(i => i.s.id === "diff" && (i.st === "soon" || i.st === "overdue"));
    const rows = d.issues.map(x => `<div class="mi issue"><b>OPEN</b><span>${esc(x.item)}<small>${esc(x.due || "")}${x.note ? " · " + esc(x.note) : ""}</small></span></div>`)
      .concat(d.planned.map(x => `<div class="mi plan"><b>PLAN</b><span>${esc(x.item)}<small>${esc(x.when || "")}</small></span></div>`));
    const tip = diffSoon && d.planned.some(p => /gear/i.test(p.item))
      ? `<p class="mi-tip">BUNDLE: diff fluid is due around ${fmt(diffSoon.next)} mi. Do it with the regear and reseal the rear diff at the same time.</p>` : "";
    $("#mtIssues", root).innerHTML = `<div class="dg-title"><span class="lbl">OPEN ISSUES + PLANNED</span><span class="state">${rows.length}</span></div>${rows.join("") || `<p class="empty">Nothing open.</p>`}${tip}`;
  }
  function renderDetail() {
    const el = $("#mtDetail", root);
    const it = items().find(i => i.s.id === selId) || items()[0]; selId = it.s.id;
    const hist = d.history.filter(h => it.s.match.test(h.item));
    el.innerHTML = `
      <div class="dg-title"><span class="lbl">${esc(it.s.name)}</span><span class="state mt-${it.st}">${ST_LABEL[it.st]}</span></div>
      <p class="dd-note">${esc(it.s.why)} Interval: every ${fmt(it.s.every)} mi.</p>
      <div class="lbl">HISTORY</div>
      <div class="md-h">${hist.length ? hist.map(h => `<span>${h.mi == null ? "?" : (h.approx ? "~" : "") + fmt(h.mi)} mi</span><span>${esc(h.item)}</span>`).join("") : `<span class="dim">No record yet.</span><span></span>`}</div>
      <div class="row md-btns"><button class="dg-btn" id="mdLog">LOG ${esc(it.s.name.split(" ")[0].toUpperCase())}</button><button class="dg-btn link" id="mdAsk">ASK RAVEN</button></div>`;
    $("#mdLog", root).onclick = () => openForm(it.s.id);
    $("#mdAsk", root).onclick = () => say(`${it.s.name}: RAVEN will suggest parts, fluids and torque specs for your truck once AI is online (Phase 2).`);
  }
  function render() { renderTabs(); renderBody(); renderSum(); renderIssues(); renderDetail(); }

  function editOdo() {
    openFormRaw(`<div class="lbl">UPDATE ODOMETER</div><label class="fl">MILES<input id="fOdo" inputmode="numeric" value="${d.odo}"></label>
      <p class="hint">Type what the cluster shows. The truck doesn't share its odometer over OBD (yet), so the dash adds miles driven to this number.</p>`, () => {
      const v = parseInt($("#fOdo", root).value.replace(/\D/g, ""), 10); if (v > 0) { d.odo = v; persist(); say(`Odometer set to ${fmt(v)} mi.`); }
    });
  }
  function openForm(id) {
    const opts = SCHEDULE.map(s => `<option value="${s.id}" ${s.id === id ? "selected" : ""}>${esc(s.name)}</option>`).join("") + `<option value="other">Other…</option>`;
    openFormRaw(`<div class="lbl">LOG SERVICE</div>
      <label class="fl">ITEM<select id="fItem">${opts}</select></label>
      <label class="fl">MILES<input id="fMi" inputmode="numeric" value="${d.odo}"></label>
      <label class="fl">NOTE<input id="fNote" placeholder="Parts, shop, fluid brand…"></label>`, () => {
      const id = $("#fItem", root).value; const s = SCHEDULE.find(x => x.id === id);
      const mi = parseInt($("#fMi", root).value.replace(/\D/g, ""), 10) || d.odo;
      const note = $("#fNote", root).value.trim();
      d.history.push({ item: s ? s.name : (note || "Service"), mi, date: new Date().toISOString().slice(0, 10), note: s ? note : "" });
      if (mi > d.odo) d.odo = mi; selId = id; persist(); chime("msg"); say(`Logged: ${s ? s.name : note} at ${fmt(mi)} mi.`, "", true);
    });
  }
  function openFormRaw(html, onSave) {
    const f = $("#mtForm", root); f.hidden = false;
    f.innerHTML = `<div class="mf">${html}<div class="row"><button class="dg-btn" id="fCancel">CANCEL</button><button class="dg-btn on" id="fSave">SAVE</button></div></div>`;
    $("#fCancel", root).onclick = () => { f.hidden = true; };
    $("#fSave", root).onclick = () => { onSave(); f.hidden = true; };
  }
  let persist = function () { d.sample = false; save(d); render(); };

  $("#mtFile", root).onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try { const b = JSON.parse(await file.text()); d = fromBaseline(b); d.sample = false; save(d); selId = null; render();
      say(`Baseline imported: odometer ${fmt(d.odo)} mi, ${d.history.length} service records, ${Object.entries(d.mods).filter(([k]) => !k.startsWith("aux_")).flatMap(([, v]) => v).length} mods. Stored on this tablet only.`); chime("msg"); }
    catch (err) { say(`Couldn't read that baseline (${err.message}). Numbers in the file can't have commas: write 113893, not 113,893.`, "warn"); }
    e.target.value = "";
  };
  function exportData() {
    const out = { vehicle: { ...d.vehicle, odometer_mi: Math.round(d.odo), odometer_mi_approx: Math.round(d.odo), odometer_as_of: new Date().toISOString().slice(0, 10) }, service_history: d.history.map(h => ({ item: h.item, odometer_mi: h.mi, approx: h.approx || undefined, date: h.date || undefined, note: h.note || undefined })),
      open_issues: d.issues, planned: d.planned, deletes: d.deletes, mods: d.mods, electrical: d.electrical };
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
    a.download = `riglink-maint-${new Date().toISOString().slice(0, 10)}.json`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  render();
  const listeners = []; let syncedAt = 0;
  const _persist = persist;
  persist = () => { _persist(); listeners.forEach(f => f()); };
  return {
    getOdo: () => d.odo,
    editOdo,
    // A finished trip adds its miles, unless the truck has been reporting its own odometer (then that is already exact).
    addMiles(mi) { if (Date.now() - syncedAt < 600000) return; d.odo = Math.round((d.odo + mi) * 10) / 10; persist(); },
    // Odometer read from the truck (CAN 310). Saved when it moves a whole mile, so MAINT due-miles stay right.
    syncOdo(mi) { syncedAt = Date.now(); if (mi > 0 && Math.floor(mi) !== Math.floor(d.odo)) { d.odo = Math.floor(mi * 10) / 10; persist(); } }, // floor: rounding 97.97 up to 98.0 saved and redrew MAINT 60 times a second
    // THIS truck, from the imported baseline (kept on this tablet only), as plain text for RAVEN.
    getProfile() {
      const v = d.vehicle || {}, L = [];
      if (d.sample) L.push("(No baseline imported yet: build, mods and history below are SAMPLE data, not this truck.)");
      L.push(`Vehicle: ${[v.year, v.make, v.model, v.drive, v.engine, v.transmission].filter(Boolean).join(", ")}${v.axle_ratio ? `, ${v.axle_ratio} gears` : ""}${v.pcm ? `. PCM: ${v.pcm}` : ""}. Odometer about ${fmt(d.odo)} mi.`);
      const mods = Object.entries(d.mods || {}).filter(([k]) => !k.startsWith("aux_"));
      if (mods.length) L.push("Mods: " + mods.map(([g, list]) => `${g.replace(/_/g, " ")}: ${list.join(", ")}`).join("; ") + ".");
      if (d.mods?.aux_circuits_on_auxbeam) L.push("On the AUXbeam switch panel: " + d.mods.aux_circuits_on_auxbeam.join(", ") + ".");
      if (d.deletes?.length) L.push("Deletes: " + d.deletes.map(x => x.item + (x.note ? ` (${x.note})` : "")).join("; "));
      const h = [...d.history].sort((a, b) => (b.mi ?? -1) - (a.mi ?? -1));
      if (h.length) L.push("Service history (newest first): " + h.map(x => `${x.mi == null ? "?" : (x.approx ? "~" : "") + fmt(x.mi)} mi${x.date ? " " + x.date : ""}: ${x.item}${x.note ? ` (${x.note})` : ""}`).join("; "));
      if (d.issues?.length) L.push("Open issues: " + d.issues.map(x => x.item + (x.due ? `, due ${x.due}` : "") + (x.note ? ` (${x.note})` : "")).join("; "));
      if (d.planned?.length) L.push("Planned: " + d.planned.map(x => x.item + (x.when ? `, ${x.when}` : "") + (x.app_impact ? ` (${x.app_impact})` : "")).join("; "));
      if (d.electrical) L.push("Electrical: " + Object.entries(d.electrical).map(([k, x]) => `${k.replace(/_/g, " ")}: ${x}`).join(" "));
      return L.join("\n");
    },
    getStatus: () => ({ items: items().map(i => ({ id: i.s.id, name: i.s.name, st: i.st, left: i.left, next: i.next })), issues: d.issues, sample: d.sample }),
    logInspection(id, note) {
      const s = SCHEDULE.find(x => x.id === id); if (!s) return;
      d.history.push({ item: s.name + " (inspected)", mi: d.odo, date: new Date().toISOString().slice(0, 10), note: note || "Pre-trip check" }); persist();
    },
    onChange: f => listeners.push(f),
  };
}
