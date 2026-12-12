// PRE-TRIP: builds a checklist for the trip you describe, from local rules,
// MAINT status, open issues, DIAG codes and live sensors. Works offline;
// RAVEN adds trip-specific advice once AI is online (Phase 2).

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const KEY = "rl-pretrip-v1";
const TANK_GAL = 26;

const TERRAIN = [["pavement", "PAVEMENT"], ["gravel", "GRAVEL"], ["twotrack", "2-TRACK"], ["rocky", "ROCKY"], ["mud", "MUD / SNOW"], ["sand", "SAND"], ["water", "WATER XING"]];
const REMOTE = [["cell", "CELL"], ["starlink", "STARLINK ONLY"], ["none", "NO SIGNAL"]];
const DEFAULT_TRIP = { name: "Spring mountain run", days: 4, miles: 380, terrain: ["gravel", "twotrack", "rocky", "water"], camper: true, towing: false, remote: "starlink" };

function loadState() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } }
function saveState(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} }

// --- checklist rules -------------------------------------------------------
function build(trip, ctx, done = {}) {
  const L = []; const add = (sec, id, text, o = {}) => L.push({ sec, id, text, ...o });
  const t = new Set(trip.terrain); const offroad = ["twotrack", "rocky", "mud", "sand", "water"].some(x => t.has(x));
  const mpg = trip.camper || trip.towing ? 11 : 13;

  // AUTO: truck computer + sensors
  add("AUTO · TRUCK COMPUTER", "a_codes", "No active trouble codes", { auto: "codes" });
  add("AUTO · TRUCK COMPUTER", "a_batt", "Battery and charging", { auto: "batt" });
  add("AUTO · TRUCK COMPUTER", "a_cool", "Coolant warms up normally", { auto: "cool" });
  add("AUTO · TRUCK COMPUTER", "a_trans", "Trans temp normal at warm-up", { auto: "trans" });
  add("AUTO · TRUCK COMPUTER", "a_fuel", `Fuel range covers ${trip.miles} mi (${mpg} mpg loaded)`, { auto: "fuel", mpg });
  add("AUTO · TRUCK COMPUTER", "a_tires", "Tire pressures within 10% of base", { auto: "tires" });
  add("AUTO · TRUCK COMPUTER", "a_maint", `No maintenance comes due in the next ${trip.miles} mi`, { auto: "maint" });

  // From MAINT + DIAG
  for (const i of ctx.maint.items) {
    if (i.id === "brakeI" && (i.st === "overdue" || i.st === "soon" || done.m_brake)) add("FLAGGED BY MAINT", "m_brake", "Inspect brake pads and rotors", { why: done.m_brake ? "Inspection logged in MAINT." : `Brake inspection is ${i.st === "overdue" ? "overdue" : "due soon"} in MAINT. Logs an inspection when checked.`, logs: "brakeI", flag: true });
    if (i.id === "front" && (offroad || i.st !== "ok")) add(t.has("rocky") ? "FLAGGED BY MAINT" : "CHASSIS + SUSPENSION", "m_front", "Ball joints, tie rod ends, CV boots: check for play, tears, grease", { why: "Logs a front-end inspection in MAINT when checked.", logs: "front", flag: i.st === "overdue" });
  }
  for (const x of ctx.maint.issues) if (/diff/i.test(x.item)) add("FLAGGED BY MAINT", "m_diffleak", "Rear diff: check fluid level and the leak", { why: `Open issue: ${x.item}. Top off before leaving.`, flag: true });
  for (const c of ctx.codes.pending.concat(ctx.codes.stored)) {
    if (/^P030[1-8]$/.test(c)) add("FLAGGED BY DIAG", "d_" + c, `Cylinder ${c[4]} misfire: inspect plug and coil`, { why: `${c} is ${ctx.codes.pending.includes(c) ? "pending" : "stored"}. Don't head somewhere remote with an active misfire.`, flag: true });
  }

  // Base walk-around
  add("TIRES + WHEELS", "t_lugs", "Lug nuts torqued");
  add("TIRES + WHEELS", "t_side", "Sidewalls and tread: cuts, chunks, plugs");
  add("TIRES + WHEELS", "t_spare", "Spare aired up and mount secure");
  add("FLUIDS", "f_levels", "Oil, coolant and brake fluid levels");
  add("FLUIDS", "f_leaks", "Look under the truck for fresh drips");
  add("CHASSIS + SUSPENSION", "c_shocks", "Bilstein shocks: no leaks; coil seats tight");
  add("ELECTRICAL", "e_lights", "Head, brake and turn lights work");
  add("ELECTRICAL", "e_aux", "AUXbeam circuits: ditch, rock and off-road lights");
  add("RECOVERY + SAFETY", "r_air", "Air compressor, tire plug kit, pressure gauge");
  add("RECOVERY + SAFETY", "r_first", "First aid kit and fire extinguisher");
  add("NAV + COMMS", "n_maps", "onX offline maps downloaded for the route");
  add("NAV + COMMS", "n_plan", "Someone knows the route and return date");

  // Terrain / trip driven
  if (offroad) { add("RECOVERY + SAFETY", "r_kit", "Recovery kit: straps, soft shackles, traction boards, shovel"); add("TIRES + WHEELS", "t_deflate", "Tire deflators for airing down"); }
  if (t.has("rocky")) { add("CHASSIS + SUSPENSION", "c_armor", "Bumper and skid plate bolts tight"); add("CHASSIS + SUSPENSION", "c_ucas", "Upper control arm bolts and bushings"); }
  if (t.has("water")) { add("FLUIDS", "f_breathers", "Diff and transfer case breather tubes clear and routed high"); add("FLUIDS", "f_after", "Plan: check diffs for milky fluid after crossings"); }
  if (t.has("mud")) add("RECOVERY + SAFETY", "r_chains", "Chains or extra traction boards");
  if (t.has("sand")) add("TIRES + WHEELS", "t_sand", "Plan sand pressures (37s usually 15–20 psi)");
  if (trip.days >= 3) { add("RECOVERY + SAFETY", "r_water", `Water and food for ${trip.days} days plus a spare day`); add("ELECTRICAL", "e_fuses", "Spare fuses, zip ties, electrical tape"); }
  if (trip.days >= 5) add("FLUIDS", "f_spares", "Spare quart of oil and a jug of coolant");
  if (trip.camper) {
    add("CAMPER + POWER", "p_tie", "EXO camper tie-downs and clamps torqued");
    add("CAMPER + POWER", "p_eco", "EcoFlow River Pro charged; solar panel connected");
    add("CAMPER + POWER", "p_fridge", "Fridge internal battery charged");
  }
  if (trip.towing) { add("TOWING", "w_hitch", "Hitch pin, clip and safety chains"); add("TOWING", "w_brake", "Trailer brake controller test"); add("TOWING", "w_lights", "Trailer lights"); }
  if (trip.remote !== "cell") { add("NAV + COMMS", "n_starlink", "Starlink powers up and connects"); add("NAV + COMMS", "n_sat", "Satellite messenger charged and paired"); }
  if (trip.remote === "none") add("NAV + COMMS", "n_paper", "Paper map or offline backup of the route");
  return L;
}

// --- auto check evaluation --------------------------------------------------
function evalAuto(item, s, ctx, trip) {
  if (!s) return { st: "wait", msg: "WAITING FOR DATA" };
  const need = { batt: "volts", cool: "cool", trans: "trans", fuel: "fuel" }[item.auto];
  if (need && s[need] == null) return { st: "wait", msg: "NO DATA YET" };
  switch (item.auto) {
    case "codes": {
      const p = ctx.codes.pending.filter(c => !/P0456/.test(c)), st = ctx.codes.stored.filter(c => !/P0456/.test(c));
      const known = ctx.codes.stored.includes("P0456") ? " · P0456 KNOWN" : "";
      return p.length || st.length ? { st: "fail", msg: [...st, ...p].join(", ") + known } : { st: "pass", msg: "CLEAR" + known };
    }
    case "batt": return s.spd < 1 && s.rpm < 100 ? (s.volts >= 12.4 ? { st: "pass", msg: s.volts.toFixed(1) + " V RESTING" } : { st: "fail", msg: s.volts.toFixed(1) + " V · WEAK" })
      : (s.volts >= 13.6 && s.volts <= 14.9 ? { st: "pass", msg: s.volts.toFixed(1) + " V CHARGING" } : { st: "fail", msg: s.volts.toFixed(1) + " V · CHECK ALTERNATOR" });
    case "cool": return s.cool < 180 ? { st: "wait", msg: `WARMING · ${Math.round(s.cool)}°F` } : (s.cool < 225 ? { st: "pass", msg: Math.round(s.cool) + "°F" } : { st: "fail", msg: Math.round(s.cool) + "°F · HOT" });
    case "trans": return s.trans < 120 ? { st: "wait", msg: `WARMING · ${Math.round(s.trans)}°F` } : (s.trans < 210 ? { st: "pass", msg: Math.round(s.trans) + "°F" } : { st: "fail", msg: Math.round(s.trans) + "°F · HOT" });
    case "fuel": { const range = s.fuel / 100 * TANK_GAL * item.mpg; const need = trip.miles * 1.2;
      return range >= need ? { st: "pass", msg: `≈${Math.round(range)} MI RANGE` } : { st: "fail", msg: `≈${Math.round(range)} MI · PLAN A FUEL STOP` }; }
    case "tires": { if (!s.tires) return { st: "wait", msg: "CHECK BY HAND · NO TPMS ON THE OBD PORT" }; const low = s.tires.map((v, i) => [v, i]).filter(([v]) => v < 40 * 0.9);
      return low.length ? { st: "fail", msg: low.map(([v, i]) => ["LF", "RF", "LR", "RR"][i] + " " + Math.round(v)).join(" · ") + " PSI" } : { st: "pass", msg: s.tires.map(v => Math.round(v)).join(" / ") + " PSI" }; }
    case "maint": { const due = ctx.maint.items.filter(i => i.st === "overdue" || (i.left != null && i.left < trip.miles));
      return due.length ? { st: "fail", msg: due.map(i => i.name.split(/[ ,+(]/)[0].toUpperCase()).join(", ") } : { st: "pass", msg: "NOTHING DUE" }; }
  }
  return { st: "wait", msg: "" };
}

export function initPretrip({ root, getSample, maint, diag, say, chime }) {
  const saved = loadState();
  let trip = saved?.trip || { ...DEFAULT_TRIP }; let done = saved?.done || {}; let list = [];
  const persist = () => saveState({ trip, done });
  const ctx = () => ({ maint: maint.getStatus(), codes: diag.getCodes() });

  root.innerHTML = `
    <div class="pt-setup tile" id="ptSetup"></div>
    <div class="pt-sum tile" id="ptSum"></div>
    <div class="pt-list tile"><div class="pt-scroll" id="ptList"></div></div>`;

  function renderSetup() {
    $("#ptSetup", root).innerHTML = `
      <div class="dg-title"><span class="lbl">TRIP</span><span class="state">${maint.getStatus().sample ? "SAMPLE MAINT DATA" : "USING YOUR BASELINE"}</span></div>
      <input class="pt-name" id="ptName" value="${esc(trip.name)}" aria-label="Trip name">
      <div class="pt-steppers">
        <div class="stp"><span class="lbl">DAYS OUT</span><div><button data-step="days:-1">−</button><b>${trip.days}</b><button data-step="days:1">+</button></div></div>
        <div class="stp"><span class="lbl">MILES</span><div><button data-step="miles:-50">−</button><b>${trip.miles}</b><button data-step="miles:50">+</button></div></div>
      </div>
      <div class="lbl">TERRAIN</div>
      <div class="pt-chips">${TERRAIN.map(([k, n]) => `<button data-terrain="${k}" class="${trip.terrain.includes(k) ? "on" : ""}">${n}</button>`).join("")}</div>
      <div class="pt-chips">
        <button data-flag="camper" class="${trip.camper ? "on" : ""}">CAMPER ON</button>
        <button data-flag="towing" class="${trip.towing ? "on" : ""}">TOWING</button>
      </div>
      <div class="lbl">SIGNAL OUT THERE</div>
      <div class="pt-chips">${REMOTE.map(([k, n]) => `<button data-remote="${k}" class="${trip.remote === k ? "on" : ""}">${n}</button>`).join("")}</div>`;
    $("#ptName", root).onchange = e => { trip.name = e.target.value; persist(); };
    $$("[data-step]", root).forEach(b => b.onclick = () => { const [k, dv] = b.dataset.step.split(":"); trip[k] = Math.max(k === "days" ? 1 : 50, Math.min(k === "days" ? 21 : 3000, trip[k] + +dv)); rebuild(); });
    $$("[data-terrain]", root).forEach(b => b.onclick = () => { const k = b.dataset.terrain; trip.terrain = trip.terrain.includes(k) ? trip.terrain.filter(x => x !== k) : [...trip.terrain, k]; rebuild(); });
    $$("[data-flag]", root).forEach(b => b.onclick = () => { trip[b.dataset.flag] = !trip[b.dataset.flag]; rebuild(); });
    $$("[data-remote]", root).forEach(b => b.onclick = () => { trip.remote = b.dataset.remote; rebuild(); });
  }

  let autoState = {};
  function renderList() {
    const secs = []; for (const it of list) { let g = secs.find(x => x.name === it.sec); if (!g) secs.push(g = { name: it.sec, items: [] }); g.items.push(it); }
    $("#ptList", root).innerHTML = secs.map(g => `
      <div class="pt-sec"><div class="pt-sh"><span>${g.name}</span><span>${g.items.filter(i => i.auto ? autoState[i.id]?.st === "pass" : done[i.id]).length}/${g.items.length}</span></div>
      ${g.items.map(i => i.auto
        ? `<div class="pt-item auto ${autoState[i.id]?.st || "wait"}" data-id="${i.id}"><i class="box"></i><span class="pt-t">${esc(i.text)}</span><span class="pt-r">${esc(autoState[i.id]?.msg || "")}</span></div>`
        : `<button class="pt-item ${done[i.id] ? "done" : ""} ${i.flag ? "flag" : ""}" data-id="${i.id}"><i class="box"></i><span class="pt-t">${esc(i.text)}${i.why ? `<small>${esc(i.why)}</small>` : ""}</span><span class="pt-r">${done[i.id] ? "CHECKED" : (i.logs ? "LOGS TO MAINT" : "")}</span></button>`).join("")}
      </div>`).join("");
    $$("button.pt-item", root).forEach(b => b.onclick = () => toggle(b.dataset.id));
  }
  function toggle(id) {
    const it = list.find(x => x.id === id); done[id] = !done[id]; persist();
    if (done[id] && it.logs) { maint.logInspection(it.logs, "Pre-trip: " + trip.name); say(`${it.text.split(":")[0]}: inspection logged in MAINT.`, "", true); }
    chime(done[id] ? "msg" : null); renderList(); renderSum();
  }
  function renderSum() {
    const manual = list.filter(i => !i.auto), autos = list.filter(i => i.auto);
    const m = manual.filter(i => done[i.id]).length, a = autos.filter(i => autoState[i.id]?.st === "pass").length;
    const fails = autos.filter(i => autoState[i.id]?.st === "fail").length, waits = autos.filter(i => autoState[i.id]?.st === "wait").length;
    const openFlags = manual.filter(i => i.flag && !done[i.id]).length;
    const total = list.length, cnt = m + a, pct = total ? cnt / total : 0;
    let verdict = "IN PROGRESS", vcls = "prog";
    if (cnt === total) { verdict = "GO"; vcls = "go"; }
    else if (m === manual.length && !openFlags && waits && !fails) { verdict = "WARMING UP"; vcls = "prog"; }
    else if (m === manual.length && fails) { verdict = "GO WITH FLAGS"; vcls = "flags"; }
    const R = 54, C = 2 * Math.PI * R;
    $("#ptSum", root).innerHTML = `
      <div class="pt-ring"><svg viewBox="0 0 128 128" width="128" height="128"><circle cx="64" cy="64" r="${R}" class="rb"/><circle cx="64" cy="64" r="${R}" class="rf ${vcls}" stroke-dasharray="${C * pct} ${C}" transform="rotate(-90 64 64)"/></svg><div class="pt-rv"><b>${cnt}</b><small>/ ${total}</small></div></div>
      <div class="pt-sumtxt">
        <div class="pt-verdict ${vcls}">${verdict}</div>
        <div class="pt-meta">${m}/${manual.length} MANUAL · ${a}/${autos.length} AUTO${fails ? ` · <span class="f">${fails} AUTO FLAG${fails > 1 ? "S" : ""}</span>` : ""}${openFlags ? ` · <span class="f">${openFlags} FLAGGED ITEM${openFlags > 1 ? "S" : ""}</span>` : ""}</div>
        <div class="row pt-btns"><button class="dg-btn" id="ptReset">RESET CHECKS</button><button class="dg-btn link" id="ptAsk">ASK RAVEN FOR THIS TRIP</button></div>
      </div>`;
    $("#ptReset", root).onclick = () => { done = {}; persist(); renderList(); renderSum(); say("Checklist reset for a new trip.", "", true); };
    $("#ptAsk", root).onclick = () => say(`RAVEN will tailor "${trip.name}" (${trip.days} days, ${trip.miles} mi) with route-specific advice once AI is online in Phase 2. The local checklist works offline either way.`);
  }
  function rebuild() { persist(); list = build(trip, ctx(), done); renderSetup(); update(true, true); renderList(); renderSum(); }

  function update(visible, force) {
    if (!visible && !force) return;
    const s = getSample(), c = ctx(); let changed = false;
    for (const it of list) if (it.auto) { let r; try { r = evalAuto(it, s, c, trip); } catch { r = { st: "wait", msg: "NO DATA YET" }; } const prev = autoState[it.id]; if (!prev || prev.st !== r.st || prev.msg !== r.msg) { autoState[it.id] = r; changed = true; } }
    if (changed && !force) { renderList(); renderSum(); }
  }
  maint.onChange(() => { if (!root.hidden) rebuild(); });
  rebuild();
  return { update, rebuild };
}
