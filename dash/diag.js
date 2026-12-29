// DIAG screen: trouble codes, readiness monitors, Hemi misfire counters,
// and a live PID explorer. Runs on demo data until the CX hookup lands.

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// Generic SAE definitions, plus notes for this truck where they help.
const DTC = {
  P0117: ["Coolant temp sensor circuit low", "warn"],
  P0118: ["Coolant temp sensor circuit high", "warn"],
  P0128: ["Coolant below thermostat temperature", "info", "Usually a thermostat stuck open. Slow warm-up and weak heater are the giveaways."],
  P0171: ["System too lean, bank 1", "warn", "Look for vacuum leaks or a dirty MAF sensor first."],
  P0174: ["System too lean, bank 2", "warn", "Look for vacuum leaks or a dirty MAF sensor first."],
  P0300: ["Random or multiple cylinder misfire", "danger"],
  P0335: ["Crankshaft position sensor A circuit", "danger"],
  P0340: ["Camshaft position sensor A circuit, bank 1", "danger"],
  P0420: ["Catalyst efficiency below threshold, bank 1", "warn"],
  P0430: ["Catalyst efficiency below threshold, bank 2", "warn"],
  P0440: ["Evaporative emission system malfunction", "info"],
  P0441: ["EVAP incorrect purge flow", "info"],
  P0442: ["EVAP small leak detected", "info", "Start with the gas cap seal."],
  P0455: ["EVAP large leak detected", "info", "Start with the gas cap: missing, loose or cross-threaded."],
  P0456: ["EVAP very small leak detected", "info", "Your history: returns in summer heat. Already replaced the gas cap, charcoal canister, tank-top purge solenoid and the intake purge valve (several times). The new purge control valve is the fix that has lasted."],
  P0500: ["Vehicle speed sensor malfunction", "warn"],
  P0507: ["Idle RPM higher than expected", "info"],
  P0521: ["Oil pressure sensor range or performance", "warn", "Verify real oil pressure with a mechanical gauge before trusting the sender."],
  P0562: ["System voltage low", "warn"],
  P0563: ["System voltage high", "warn"],
  P0700: ["Transmission control system: MIL request", "warn", "The transmission computer has its own code stored. RIG//LINK will need to read the TCM directly."],
  P0730: ["Incorrect gear ratio", "warn", "Can follow a regear if the computer wasn't updated. Yours was set for the 37s, so treat this one as real."],
};
for (let c = 1; c <= 8; c++) DTC["P030" + c] = [`Cylinder ${c} misfire detected`, "danger",
  "On the 5.7 Hemi, one cylinder that keeps misfiring can be an early sign of lifter or cam wear. Check plugs and coils first, then watch its misfire counter below."];
function lookup(code) {
  if (DTC[code]) return DTC[code];
  const sys = { P: "Powertrain", B: "Body", C: "Chassis", U: "Network" }[code[0]] || "Unknown";
  const mfr = code[1] === "1" || code[1] === "3";
  return [mfr ? `${sys} code, manufacturer-specific` : `${sys} code`, "info", mfr ? "Ram-specific code. RAVEN will look it up once AI is online (Phase 2)." : "Not in the offline dictionary yet. RAVEN will look it up once AI is online."];
}

const DEMO = () => ({
  mil: true,
  stored: [{ code: "P0456", seen: "Nov 28", ff: { RPM: "742", LOAD: "17%", COOLANT: "196°F", SPEED: "0 mph", "FUEL SYS": "CLOSED LOOP", "FUEL LEVEL": "58%", AMBIENT: "41°F", "RUN TIME": "0:00:12" } }],
  pending: [{ code: "P0304", seen: "Today", ff: { RPM: "1460", LOAD: "41%", COOLANT: "203°F", SPEED: "47 mph", "FUEL SYS": "CLOSED LOOP", "STFT B2": "+3%", "LTFT B2": "+6%", INTAKE: "81°F" } }],
  permanent: [{ code: "P0456", seen: "Nov 28" }],
  baseline: [],
  ready: { MISFIRE: "ok", "FUEL SYSTEM": "ok", COMPONENTS: "ok", CATALYST: "ok", "HEATED CAT": "na", EVAP: "inc", "SECONDARY AIR": "na", "O2 SENSOR": "ok", "O2 HEATER": "ok", EGR: "na" },
  misfire: [0, 1, 0, 34, 2, 0, 1, 0],   // cylinders 1..8, this drive
  misAvg: [0, 1, 0, 11, 1, 0, 0, 0],     // average of recent drives
});

const PIDS = [
  ["01 0D", "VEHICLE SPEED", s => s.spd.toFixed(0), "mph"],
  ["01 0C", "ENGINE RPM", s => Math.round(s.rpm), "rpm"],
  ["01 04", "ENGINE LOAD", s => s.load.toFixed(0), "%"],
  ["01 05", "COOLANT TEMP", s => s.cool.toFixed(0), "°F"],
  ["TCM 22 04FE", "TRANS TEMP", s => s.trans.toFixed(0), "°F", "TRANSMISSION MODULE · OBDb"],
  ["TCM 22 5503", "GEAR", s => s.gear, "", "TRANSMISSION MODULE · OBDb"],
  ["CAN 2A0", "OIL PRESSURE", s => s.oilP.toFixed(0), "psi", "BROADCAST CAN · BYTE 2"],
  ["01 0F", "INTAKE AIR TEMP", s => s.iat.toFixed(0), "°F"],
  ["01 42", "MODULE VOLTAGE", s => s.volts.toFixed(2), "V"],
  ["01 2F", "FUEL LEVEL", s => s.fuel.toFixed(0), "%"],
    ["CAN 2A0", "OIL TEMP", s => s.oil.toFixed(0), "°F", "BROADCAST CAN · BYTE 3"],
  ["CAN 310", "ODOMETER", s => s.odo.toFixed(1), "mi", "BROADCAST CAN · BYTES 4-6"],
];

// Live scan result -> the shape the screen uses. Misfire counters (Mode 06) aren't read yet.
const RD_CONT = [["MISFIRE", 0], ["FUEL SYSTEM", 1], ["COMPONENTS", 2]];
const RD_NC = [["CATALYST", 0], ["HEATED CAT", 1], ["EVAP", 2], ["SECONDARY AIR", 3], ["O2 SENSOR", 5], ["O2 HEATER", 6], ["EGR", 7]];
function fromScan(r) {
  const ready = {}; const b = r.monitors;
  if (b) {
    for (const [n, i] of RD_CONT) ready[n] = !(b[1] & (1 << i)) ? "na" : (b[1] & (1 << (i + 4)) ? "inc" : "ok");
    for (const [n, i] of RD_NC) ready[n] = !(b[2] & (1 << i)) ? "na" : (b[3] & (1 << i) ? "inc" : "ok");
  }
  const now = "NOW";
  return { live: true, mil: b ? !!(b[0] & 0x80) : r.stored.length > 0, stored: r.stored.map(code => ({ code, seen: now })), pending: r.pending.map(code => ({ code, seen: now })),
    permanent: [], baseline: [], ready, misfire: [], misAvg: [] };
}

export function initDiag({ root, getSample, say, chime, liveLink = () => null }) {
  let data = DEMO(); let tab = "stored"; let sel = null; let confirming = false;

  root.innerHTML = `
    <div class="dg-codes tile">
      <div class="dg-head">
        <span class="mil" id="dgMil">CHECK ENGINE</span>
                <span class="sp"></span>
        <button class="dg-btn" id="dgScan">RESCAN</button>
        <button class="dg-btn danger" id="dgClear">CLEAR CODES</button>
      </div>
      <div class="dg-tabs" id="dgTabs"></div>
      <div class="dg-list" id="dgList"></div>
      <div class="dg-detail" id="dgDetail"></div>
      <div class="dg-confirm" id="dgConfirm" hidden>
        <div class="lbl">CLEAR CODES?</div>
        <p>Clears stored and pending codes and turns off the check engine light. It also resets the readiness monitors, so an emissions inspection fails until you complete a full drive cycle. Permanent codes stay until the truck confirms the fix on its own.</p>
        <div class="row"><button class="dg-btn" id="dgNo">KEEP CODES</button><button class="dg-btn danger" id="dgYes">CLEAR NOW</button></div>
      </div>
    </div>
    <div class="dg-ready tile">
      <div class="dg-title"><span class="lbl">READINESS</span><span class="state" id="dgReadySum"></span></div>
      <div class="ready-grid" id="dgReady"></div>
    </div>
    <div class="dg-mis tile">
      <div class="dg-title"><span class="lbl">MISFIRE COUNT · THIS DRIVE</span><span class="state">MODE 06</span></div>
      <div class="mis-banks" id="dgMis"></div>
      <div class="note" id="dgMisNote"></div>
    </div>
    <div class="dg-pids tile">
      <div class="dg-title"><span class="lbl">PID EXPLORER</span><span class="state">ISO 15765-4 CAN 11/500 · DEMO</span></div>
      <div class="pid-table"><table><thead><tr><th>PID</th><th>NAME</th><th class="r">VALUE</th><th>UNIT</th><th>NOTE</th></tr></thead><tbody id="dgPids"></tbody></table></div>
    </div>`;

  const tabs = [["stored", "STORED"], ["pending", "PENDING"], ["permanent", "PERMANENT"], ["baseline", "BASELINE"]];
  function renderHead() {
    const mil = $("#dgMil", root); mil.classList.toggle("on", data.mil); mil.textContent = data.mil ? "CHECK ENGINE · ON" : "CHECK ENGINE · OFF";
    $("#dgTabs", root).innerHTML = tabs.map(([k, n]) => `<button data-tab="${k}" class="${k === tab ? "on" : ""}">${n}<b>${data[k].length}</b></button>`).join("");
    $$("#dgTabs button", root).forEach(b => b.onclick = () => { tab = b.dataset.tab; sel = data[tab][0] || null; render(); });
  }
  function renderList() {
    const list = data[tab]; const el = $("#dgList", root);
    if (!list.length) {
      el.innerHTML = tab === "baseline"
        ? `<p class="empty">Codes your build always shows (from the ASC delete) land here after the first real scan. They stay listed quietly and never set off alarms.</p>`
        : `<p class="empty">No ${tab} codes.</p>`;
      return;
    }
    el.innerHTML = list.map((c, i) => { const [t, sev] = lookup(c.code); return `<button class="code ${sev} ${sel === c ? "on" : ""}" data-i="${i}"><span class="cc">${c.code}</span><span class="ct">${esc(t)}</span><span class="cs">${c.seen || ""}</span></button>`; }).join("");
    $$(".code", el).forEach(b => b.onclick = () => { sel = list[+b.dataset.i]; render(); });
  }
  function renderDetail() {
    const el = $("#dgDetail", root);
    if (!sel) { el.innerHTML = `<p class="empty">${tab === "baseline" ? "" : "Select a code to see what it means."}</p>`; return; }
    const [title, sev, note] = lookup(sel.code);
    const ff = sel.ff || (data.stored.concat(data.pending).find(c => c.code === sel.code) || {}).ff;
    el.innerHTML = `
      <div class="dd-h"><span class="dd-code ${sev}">${sel.code}</span><span class="dd-t">${esc(title)}</span></div>
      ${note ? `<p class="dd-note">${esc(note)}</p>` : ""}
      ${ff ? `<div class="lbl">FREEZE FRAME · CONDITIONS WHEN IT SET</div><div class="ff">${Object.entries(ff).map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join("")}</div>` : `<p class="dd-note dim">${data.live ? "Freeze frame isn't read from the truck yet." : "Permanent codes have no freeze frame of their own."}</p>`}
      <button class="dg-btn link" id="dgAsk">ASK RAVEN ABOUT ${sel.code}</button>`;
    $("#dgAsk", root).onclick = () => say(`${sel.code}: ${title}. RAVEN will dig into causes and fixes for your truck once AI is online in Phase 2.`);
  }
  function renderReady() {
    const lab = { ok: "COMPLETE", inc: "NOT READY", na: "N/A" };
    $("#dgReady", root).innerHTML = Object.entries(data.ready).map(([k, v]) => `<div class="rd ${v}"><i></i><span>${k}</span><b>${lab[v]}</b></div>`).join("");
    const inc = Object.values(data.ready).filter(v => v === "inc").length;
    const s = $("#dgReadySum", root); s.textContent = inc ? `${inc} NOT READY · FAILS INSPECTION` : "ALL READY"; s.classList.toggle("bad", !!inc);
  }
  function renderMis() {
    if (!data.misfire.length) { $("#dgMis", root).innerHTML = ""; $("#dgMisNote", root).textContent = "MISFIRE COUNTERS (MODE 06) AREN'T READ FROM THE TRUCK YET"; return; }
    const max = Math.max(20, ...data.misfire);
    const bank = (cyls, n) => `<div class="bank"><span class="lbl">BANK ${n}</span>${cyls.map(c => { const v = data.misfire[c - 1]; const hot = v >= 10; return `<div class="cyl ${hot ? "hot" : ""}"><div class="mb"><b style="height:${Math.max(3, v / max * 100)}%"></b></div><span class="cv">${v}</span><span class="cn">CYL ${c}</span></div>`; }).join("")}</div>`;
    $("#dgMis", root).innerHTML = bank([1, 3, 5, 7], 1) + bank([2, 4, 6, 8], 2);
    const worst = data.misfire.indexOf(Math.max(...data.misfire));
    $("#dgMisNote", root).textContent = data.misfire[worst] >= 10
      ? `CYL ${worst + 1}: ${data.misfire[worst]} THIS DRIVE · AVG ${data.misAvg[worst]} · WATCH FOR LIFTER WEAR`
      : "ALL CYLINDERS CLEAN THIS DRIVE";
  }
  function render() { renderHead(); renderList(); renderDetail(); renderReady(); renderMis(); }

  async function scanLive(quiet) {
    const link = liveLink(); if (!link) return false;
    try {
      const r = await link.readCodes(); data = fromScan(r); tab = "stored"; sel = data.stored[0] || data.pending[0] || null; render();
      const n = r.stored.length + r.pending.length;
      if (!quiet || n) { chime("msg"); say(`Scan complete. ${r.stored.length} stored, ${r.pending.length} pending${n ? ": " + r.stored.concat(r.pending).join(", ") : ""}.`); }
    } catch (e) { say("Couldn't read codes from the truck: " + e.message, "warn"); }
    return true;
  }
  $("#dgScan", root).onclick = async () => { if (await scanLive()) return; data = DEMO(); tab = "stored"; sel = data.stored[0]; render(); chime("msg"); say("Scan complete. 1 stored, 1 pending. The pending misfire on cylinder 4 is the one to watch."); };
  $("#dgClear", root).onclick = () => {
    const s = getSample();
    if (data.live) { say("Clearing codes from the dash is switched off while live data is being tested. Reading codes is safe and works.", "warn"); return; }
    if (s && s.spd > 1) { say("Stop the truck before clearing codes. It's only allowed while parked.", "warn"); chime("warn"); return; }
    $("#dgConfirm", root).hidden = false;
  };
  $("#dgNo", root).onclick = () => { $("#dgConfirm", root).hidden = true; };
  $("#dgYes", root).onclick = () => {
    $("#dgConfirm", root).hidden = true;
    data.stored = []; data.pending = []; data.mil = false;
    for (const k in data.ready) if (!["MISFIRE", "FUEL SYSTEM", "COMPONENTS"].includes(k) && data.ready[k] !== "na") data.ready[k] = "inc";
    data.misfire = data.misfire.map(() => 0);
    sel = null; render(); say("Codes cleared. Permanent code P0456 stays until the truck confirms the fix. Readiness monitors reset.");
  };

  // live PID table + creeping cylinder 4 counter while driving
  let tick = 0;
  function update(visible) {
    const s = getSample(); if (!s) return;
    $(".dg-pids .state", root).textContent = "ISO 15765-4 CAN 11/500 · " + (liveLink() ? "LIVE" : "DEMO");
    tick++;
    if (s.spd > 5 && data.misfire.length && tick % 40 === 0) { data.misfire[3]++; if (visible) renderMis(); }
    if (!visible) return;
    $("#dgPids", root).innerHTML = PIDS.map(([pid, name, f, unit, note]) => {
      let v; try { v = f(s); } catch { v = "--"; } if (v == null || v === "NaN") v = "--"; const na = v === "--";
      return `<tr class="${na ? "na" : ""} ${pid.startsWith("22") ? "m22" : ""}"><td>${pid}</td><td>${name}</td><td class="r">${v}</td><td>${unit}</td><td class="nt">${note || "LIVE"}</td></tr>`;
    }).join("");
  }

  sel = data.stored[0]; render();
  return { update, scanLive, getCodes: () => ({ live: !!data.live, stored: data.stored.map(c => c.code), pending: data.pending.map(c => c.code), mil: data.mil }) };
}
