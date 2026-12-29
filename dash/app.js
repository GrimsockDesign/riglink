import { DemoDrive } from "./sim.js";
import { ObdLink, BleTransport } from "./obd.js";
import { initDiag } from "./diag.js";
import { initMaint } from "./maint.js";
import { initPretrip } from "./pretrip.js";
import { initLog } from "./log.js";
import { initRaven } from "./raven.js";
import { initVoice } from "./voice.js";
import { FILLERS } from "./intent.js";
import { TRUCK_NOTES } from "./truck.js";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

/* ---------------- prefs ---------------- */
const prefs = (() => { try { return JSON.parse(localStorage.getItem("rl-prefs") || "{}"); } catch { return {}; } })();
function savePrefs() { try { localStorage.setItem("rl-prefs", JSON.stringify(prefs)); } catch {} }
function applyPrefs() {
  const root = document.documentElement;
  root.dataset.skin = prefs.skin || "green";
  root.dataset.night = prefs.night || "0";
  if (prefs.scan != null) root.style.setProperty("--rl-scanlines", prefs.scan); else root.style.removeProperty("--rl-scanlines");
  $$("#skinBtns button").forEach(b => b.classList.toggle("on", b.dataset.skin === root.dataset.skin));
  $$("#nightBtns button").forEach(b => b.classList.toggle("on", b.dataset.night === root.dataset.night));
  $$("#scanBtns button").forEach(b => b.classList.toggle("on", b.dataset.scan === String(prefs.scan ?? ".22")));
}

/* ---------------- fit stage to window ---------------- */
// The stage is always 1280 wide. Its height follows the screen shape, from 720 (16:9) up to 820, so a 16:10
// tablet (Galaxy Tab Active3: 1920x1200, 1280x800 in Chrome) fills edge to edge with no black bars, then scales to fit.
const stage = $("#stage");
const STAGE_W = 1280, STAGE_MIN_H = 720, STAGE_MAX_H = 820;
// Centre with translate, not grid: a 1280px grid item in a smaller window overflows its track and drifts right/down.
// Skip refits while typing: the on-screen keyboard shrinks the window and would shrink the whole dash.
function fit() { if (/INPUT|TEXTAREA/.test(document.activeElement?.tagName || "")) return; const vw = document.documentElement.clientWidth || innerWidth, vh = document.documentElement.clientHeight || innerHeight;
  const h = Math.round(Math.max(STAGE_MIN_H, Math.min(STAGE_MAX_H, STAGE_W * vh / vw)));
  stage.style.height = h + "px"; stage.classList.toggle("short", h < 770);
  const s = Math.min(vw / STAGE_W, vh / h); stage.style.transform = `translate(-50%,-50%) scale(${s})`;
  const bi = $("#buildScreen"); if (bi) bi.textContent = `screen ${vw}\u00d7${vh} css px \u00b7 ${(devicePixelRatio || 1).toFixed(2)}x \u00b7 stage ${STAGE_W}\u00d7${h} at ${(s * 100).toFixed(0)}%`; }
addEventListener("resize", fit); addEventListener("focusout", () => setTimeout(fit, 300)); addEventListener("orientationchange", () => setTimeout(fit, 250));
addEventListener("load", fit); document.fonts?.ready.then(fit); fit();

/* ---------------- 7-segment gear ---------------- */
const SEG = { 0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcdfg",
  P: "abefg", R: "eg", N: "ceg", D: "bcdeg", L: "def", M: "aceg", "-": "g" }; // R/N/D drawn as r/n/d, M (manual) as a short m
const W = 98, H = 196, T = 16;
const POLY = {
  a: [[T, 0], [W - T, 0], [W - 2 * T, T], [2 * T, T]],
  d: [[2 * T, H - T], [W - 2 * T, H - T], [W - T, H], [T, H]],
  g: [[T, H / 2], [2 * T, H / 2 - T / 2], [W - 2 * T, H / 2 - T / 2], [W - T, H / 2], [W - 2 * T, H / 2 + T / 2], [2 * T, H / 2 + T / 2]],
  f: [[0, T], [T, 2 * T], [T, H / 2 - T], [0, H / 2 - T / 2]],
  b: [[W, T], [W, H / 2 - T / 2], [W - T, H / 2 - T], [W - T, 2 * T]],
  e: [[0, H / 2 + T / 2], [T, H / 2 + T], [T, H - 2 * T], [0, H - T]],
  c: [[W, H / 2 + T / 2], [W, H - T], [W - T, H - 2 * T], [W - T, H / 2 + T]],
};
const segEl = $("#seg");
const digits = [0].map(() => {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", W); svg.setAttribute("height", H); svg.setAttribute("viewBox", `-2 -2 ${W + 4} ${H + 4}`);
  const parts = {};
  for (const k in POLY) { const p = document.createElementNS(ns, "polygon"); p.setAttribute("points", POLY[k].map(q => q.join(",")).join(" ")); p.setAttribute("class", "off"); svg.appendChild(p); parts[k] = p; }
  segEl.appendChild(svg); return parts;
});
function setGearSeg(ch) { const lit = SEG[ch] ?? SEG["-"]; for (const k in digits[0]) digits[0][k].setAttribute("class", lit.includes(k) ? "on" : "off"); }

// Gear from rpm / mph when the truck doesn't report it (live): 8HP70 ratios, 3.21 axle, 37s (~35.5 in loaded).
// mph x 30.4 x ratio = engine rpm with the converter locked. Nearest ratio within ~14%, else "-".
const RATIOS = [4.71, 3.14, 2.10, 1.67, 1.29, 1.00, 0.84, 0.67], RPM_PER_MPH = 30.4;
function calcGear(mph, rpm) {
  if (mph == null || rpm == null || mph < 4 || rpm < 500) return "-";
  const r = rpm / (mph * RPM_PER_MPH); let best = -1, err = 1;
  RATIOS.forEach((q, i) => { const e = Math.abs(Math.log(r / q)); if (e < err) { err = e; best = i; } });
  return err < 0.13 ? String(best + 1) : "-";
}
function setGear(s) {
  const reported = s.gear && s.gear !== "--";
  const g = reported ? String(s.gear).toUpperCase() : calcGear(s.spd, s.rpm);
  setGearSeg(g); const el = $("#gearSrc"); el.textContent = reported ? (src === "live" ? "TCM" : "DEMO") : "CALC"; el.classList.toggle("calc", !reported);
}

/* ---------------- RPM ladder ---------------- */
const rpmEl = $("#rpm"); const BARS = 30;
for (let i = 0; i < BARS; i++) { const b = document.createElement("i"); b.style.height = (28 + (i / (BARS - 1)) * 72) + "%"; if (i >= 22) b.classList.add("hi"); if (i >= 27) b.classList.add("red"); rpmEl.appendChild(b); }
const rpmBars = [...rpmEl.children];
function setRpm(r) { const n = Math.round((r / 6000) * BARS); rpmBars.forEach((b, i) => b.classList.toggle("on", i < n)); $("#rpmVal").textContent = Math.round(r / 10) * 10;
  $("#rpmState").textContent = r >= 5400 ? "REDLINE" : r >= 4400 ? "HIGH" : ""; }

/* ---------------- gauge tiles ---------------- */
const GAUGES = {
  trans: { label: "TRANS TEMP", unit: "°F", min: 100, max: 280, warn: 220, danger: 240, rate: true },
  cool:  { label: "COOLANT",    unit: "°F", min: 100, max: 260, warn: 225, danger: 240 },
  volts: { label: "BATTERY",    unit: "V",  min: 10,  max: 16,  lowWarn: 12.8, lowDanger: 12.0, dec: 1 },
  fuel:  { label: "FUEL",       unit: "%",  min: 0,   max: 100, lowWarn: 15, lowDanger: 7 },
  oilp:  { label: "OIL PRESS",  unit: "PSI", min: 0,  max: 80,  lowWarn: 12, lowDanger: 6, runOnly: true },
  oil:   { label: "OIL TEMP",   unit: "°F", min: 100, max: 300, warn: 250, danger: 270 },
};
const HIST = 150;
for (const el of $$(".g[data-k]")) {
  const g = GAUGES[el.dataset.k];
  el.innerHTML = `<div class="top"><span class="lbl">${g.label}</span><span class="state">NOMINAL</span></div>
    <div><span class="val">--</span><span class="unit">${g.unit}</span></div>
    <canvas></canvas><div class="bar"><b></b></div><div class="note"></div>`;
  const bar = $(".bar", el);
  const tick = (v, cls) => { if (v == null) return; const u = document.createElement("u"); if (cls) u.className = cls; u.style.left = ((v - g.min) / (g.max - g.min) * 100) + "%"; bar.appendChild(u); };
  tick(g.warn); tick(g.danger, "d"); tick(g.lowWarn); tick(g.lowDanger, "d");
  g.el = el; g.hist = []; g.level = 0;
}
function level(g, v) {
  const h = g.level; // hysteresis: need to drop 3 units below a line to clear it
  if (g.danger != null && v >= g.danger - (h >= 2 ? 3 : 0)) return 2;
  if (g.warn != null && v >= g.warn - (h >= 1 ? 3 : 0)) return 1;
  if (g.lowDanger != null && v <= g.lowDanger + (h >= 2 ? 0.2 : 0)) return 2;
  if (g.lowWarn != null && v <= g.lowWarn + (h >= 1 ? (g.dec ? 0.2 : 2) : 0)) return 1;
  return 0;
}
function slopePerMin(g) { // over the last ~60 samples of sim time
  const h = g.hist; if (h.length < 20) return 0; const a = h[Math.max(0, h.length - 60)], b = h[h.length - 1];
  const dt = (b.t - a.t) / 60; return dt > 0 ? (b.v - a.v) / dt : 0;
}
function drawSpark(g) {
  const c = $("canvas", g.el); const dpr = devicePixelRatio || 1; const w = c.clientWidth, h = c.clientHeight;
  if (!w) return; if (c.width !== w * dpr) { c.width = w * dpr; c.height = h * dpr; }
  const ctx = c.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
  const col = getComputedStyle(g.el).color; const y = v => h - 2 - ((v - g.min) / (g.max - g.min)) * (h - 4);
  ctx.strokeStyle = col; ctx.globalAlpha = .18; ctx.setLineDash([2, 4]);
  for (const line of [g.warn, g.danger, g.lowWarn]) if (line != null) { ctx.beginPath(); ctx.moveTo(0, y(line)); ctx.lineTo(w, y(line)); ctx.stroke(); }
  ctx.setLineDash([]); const pts = g.hist; if (pts.length < 2) return;
  ctx.beginPath(); pts.forEach((p, i) => { const x = (i / (HIST - 1)) * w; i ? ctx.lineTo(x, y(p.v)) : ctx.moveTo(x, y(p.v)); });
  ctx.globalAlpha = 1; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.lineTo(((pts.length - 1) / (HIST - 1)) * w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.globalAlpha = .12; ctx.fillStyle = col; ctx.fill();
  const lx = ((pts.length - 1) / (HIST - 1)) * w, ly = y(pts[pts.length - 1].v); ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(lx, ly, 3, 0, 7); ctx.fill();
}
function updateGauge(k, v, simT, running = true) {
  const g = GAUGES[k]; const el = g.el;
  if (v == null || !Number.isFinite(v)) { // no reading (engine off, link down): blank, no alerts
    $(".val", el).textContent = "--"; $(".bar b", el).style.width = "0%"; el.classList.remove("warn", "danger");
    $(".state", el).textContent = "NO DATA"; $(".note", el).textContent = src === "live" ? "WAITING FOR THE TRUCK" : ""; g.level = 0; return;
  }
  g.hist.push({ v, t: simT }); if (g.hist.length > HIST) g.hist.shift();
  $(".val", el).textContent = v.toFixed(g.dec || 0);
  const pct = Math.max(0, Math.min(100, (v - g.min) / (g.max - g.min) * 100)); $(".bar b", el).style.width = pct + "%";
  const lv = g.runOnly && !running ? 0 : level(g, v); const slope = g.rate ? slopePerMin(g) : 0;
  el.classList.toggle("warn", lv === 1); el.classList.toggle("danger", lv === 2);
  let state = ["NOMINAL", "WARNING", "DANGER"][lv]; if (g.rate && slope > 4 && lv === 0 && v > 190) state = "RISING";
  $(".state", el).textContent = state;
  let note = "";
  if (k === "trans") note = (slope >= 0 ? "+" : "") + slope.toFixed(1) + "°/MIN · WARN 220 · DANGER 240";
  if (k === "cool") note = lv ? "WARN 225 · DANGER 240" : (v < 180 ? "WARMING UP" : "OPERATING TEMP");
  if (k === "volts") note = v >= 13.2 ? "CHARGING" : "NOT CHARGING";
  if (k === "fuel") note = "≈ " + Math.round(v / 100 * 26 * 12) + " MI RANGE";
  if (k === "oilp") note = !running ? "ENGINE OFF" : lv ? "LOW 12 · DANGER 6" : "CAN 2A0 · OK";
  if (k === "oil") note = src === "live" ? "CAN 2A0 · WARN 250" : "DEMO DATA";
  $(".note", el).textContent = note;
  const prev = g.level; g.level = lv;
  if (lv > prev) raise(k, lv, v);
  if (g.rate && lv === 0 && slope > 5 && v > 200 && !g.preWarned) { g.preWarned = true; say(`Trans climbing ${slope.toFixed(0)}°/min on this grade. Grab a lower gear or Tow/Haul before it gets hot.`, "warn"); }
  if (lv === 0 && v < 190) g.preWarned = false;
}

/* ---------------- spoken alerts ---------------- */
// TPMS isn't on the OBD port (it lives on the interior CAN bus), so there is no tire tile or tire alert.
const SPOKEN = { trans: "Transmission temperature", cool: "Coolant temperature", volts: "Battery voltage", fuel: "Fuel", oilp: "Oil pressure", oil: "Oil temperature" };
const LOWISH = { volts: 1, fuel: 1, oilp: 1 };
function alertSpeech(k, lv, v) {
  const g = GAUGES[k]; const head = lv === 2 ? "Danger." : "Warning.";
  const state = LOWISH[k] ? (lv === 2 ? "critically low" : "low") : (lv === 2 ? "critical" : "high");
  const act = ACTIONS[k][lv - 1][0];
  const val = `${v.toFixed(g.dec || 0)}${g.unit}`;
  return { full: `${head} ${SPOKEN[k]} ${val}. ${act}`, clip: `${head} ${SPOKEN[k]} ${state}. ${act}` };
}
const ALERT_CLIPS = () => Object.keys(ACTIONS).flatMap(k => [1, 2].map(lv => alertSpeech(k, lv, 0).clip)).concat(Object.values(FILLERS));

/* ---------------- alerts ---------------- */
const ACTIONS = {
  trans: [
    ["Grab a lower gear or Tow/Haul so the converter locks up.", "Ease off the throttle and let speed drop.", "Pull off if it reaches 240°F."],
    ["Pull off at the next safe spot.", "Idle in Park or Neutral for 3 to 5 minutes. Don't shut it off.", "Move on once it's back under 210°F."]],
  cool: [
    ["Drop the load: lower gear, less throttle.", "A/C off. Heater on full sheds extra heat.", "Pull off if it keeps climbing."],
    ["Pull over and idle. Shut down if it keeps rising.", "Never open the radiator cap hot."]],
  volts: [["The alternator may not be charging.", "Shed loads: light bar, inverter, A/C.", "Head for help before the battery runs flat."],
          ["Battery is draining fast.", "Find a safe stop while the engine still runs."]],
  fuel: [["Low fuel. Find the next fuel stop in onX."], ["Fuel critical. Stop and refuel or plan a recovery."]],
  oil: [["Oil is running hot. Lower gear, less load."], ["Pull over and let the engine idle down."]],
  oilp: [["Oil pressure is low. Ease off and keep an eye on it.", "Check the oil level at the next stop."],
         ["Shut the engine off as soon as it's safe.", "Check the oil level before restarting. Low pressure can ruin the engine in minutes."]],
};
const snoozed = {};
let current = null;
function raise(k, lv, v) {
  if (snoozed[k] && snoozed[k] > Date.now() && lv < 2) return;
  const g = GAUGES[k]; const label = g.label;
  const valTxt = `${v.toFixed(g.dec || 0)}${g.unit}`;
  current = { k, lv }; tripAlerts++;
  const a = $("#alert"); a.hidden = false; a.classList.toggle("danger", lv === 2);
  $("#aTitle").textContent = (lv === 2 ? "⚠ DANGER · " : "⚠ WARNING · ") + label;
  $("#aVal").textContent = valTxt;
  $("#aSteps").innerHTML = ""; for (const s of ACTIONS[k][lv - 1]) { const li = document.createElement("li"); li.textContent = s; $("#aSteps").appendChild(li); }
  chime(lv === 2 ? "danger" : "warn");
  say(`${label} ${lv === 2 ? "DANGER" : "warning"}: ${valTxt}. ${ACTIONS[k][lv - 1][0]}`, lv === 2 ? "danger" : "warn", true);
  const sp = alertSpeech(k, lv, v); setTimeout(() => voice.alert(sp.full, sp.clip), lv === 2 ? 900 : 600);
}
$("#aAck").onclick = () => { $("#alert").hidden = true; current = null; };
$("#aSnooze").onclick = () => { if (current) snoozed[current.k] = Date.now() + 10 * 60 * 1000; $("#alert").hidden = true; say("Snoozed for 10 minutes. Danger still breaks through."); };
$("#aAsk").onclick = () => {
  const q = current ? `What should I do about ${GAUGES[current.k].label}?` : "";
  $("#drawer").hidden = false; raven.ask(q);
};

/* ---------------- audio ---------------- */
let actx = null;
function armAudio() { if (actx) return; try { actx = new (window.AudioContext || window.webkitAudioContext)(); $("#aiAudio").textContent = "AUDIO ON"; } catch {} }
addEventListener("pointerdown", armAudio, { once: false });
function tone(f, start, dur, type = "sine", vol = .25) {
  const o = actx.createOscillator(), g = actx.createGain(); o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(0, actx.currentTime + start); g.gain.linearRampToValueAtTime(vol, actx.currentTime + start + .01);
  g.gain.exponentialRampToValueAtTime(.0001, actx.currentTime + start + dur); o.connect(g).connect(actx.destination); o.start(actx.currentTime + start); o.stop(actx.currentTime + start + dur + .05);
}
function chime(kind) {
  if (!actx || prefs.mute) return;
  if (kind === "warn") { tone(880, 0, .16, "triangle"); tone(880, .22, .16, "triangle"); }
  if (kind === "danger") { for (let i = 0; i < 3; i++) tone(440, i * .26, .2, "square", .18); }
  if (kind === "msg") { tone(1320, 0, .09, "sine", .12); tone(1760, .1, .12, "sine", .1); }
}
$("#aiAudio").onclick = e => { e.stopPropagation(); if (!actx) { armAudio(); return; } prefs.mute = !prefs.mute; savePrefs(); $("#aiAudio").textContent = prefs.mute ? "AUDIO MUTED" : "AUDIO ON"; };

/* ---------------- RAVEN footer ---------------- */
const history = []; let typing = null;
function say(text, cls = "", silent = false) {
  const t = new Date(); history.push({ t, text, cls });
  const p = document.createElement("p"); if (cls) p.className = cls;
  p.innerHTML = `<time>${t.toTimeString().slice(0, 5)}</time>`; p.append(text); $("#drawerBody").appendChild(p); $("#drawerBody").scrollTop = 1e9;
  const el = $("#aiMsg"); el.className = "msg " + cls; clearInterval(typing); let i = 0;
  typing = setInterval(() => { el.textContent = text.slice(0, ++i); if (i >= text.length) clearInterval(typing); }, 18);
  if (!silent) chime("msg");
}
$("#ai").onclick = () => { $("#drawer").hidden = !$("#drawer").hidden; };
$("#drawerClose").onclick = () => { $("#drawer").hidden = true; };

/* ---------------- net / status ---------------- */
let netSim = true, ravenQ = 0, ravenLink = { ok: null };
const online = () => navigator.onLine && netSim;
function updateNet() {
  const on = online();
  const cut = on && ravenLink.ok === false; // on a network, but RAVEN can't reach her server
  $("#stNet .dot").className = "dot " + (cut ? "link" : on ? "on" : "off");
  $("#stNet span").textContent = cut ? (ravenLink.kind === "net" ? "NO INTERNET" : "RAVEN CUT OFF") : on ? "NET ONLINE" : `NET OFFLINE${ravenQ ? " · " + ravenQ + " QUEUED" : ""}`;
  const b = $("#aiNet"); b.textContent = cut ? (ravenLink.kind === "net" ? "NO INTERNET" : "NO SERVER") + (ravenQ ? ` · ${ravenQ}` : "") : on ? (ravenQ ? `ONLINE · ${ravenQ}` : "ONLINE") : "OFFLINE" + (ravenQ ? ` · ${ravenQ}` : ""); b.classList.toggle("off", !on || cut);
}
addEventListener("online", updateNet); addEventListener("offline", updateNet);
$("#netToggle").onclick = () => {
  netSim = !netSim; updateNet();
  if (online() && ravenQ) { say(`Back online. Sending ${ravenQ} queued question${ravenQ > 1 ? "s" : ""} to RAVEN.`); raven.flush(); }
  else if (!online()) say("Signal lost. Still tracking, logging and alerting locally.");
};
function setStatus() {
  const st = link?.state || "off", o = $("#stObd");
  o.classList.toggle("relink", src === "live" && st === "reconnecting");
  if (src !== "live") { $("#stObd .dot").className = "dot link"; $("#stObd span").textContent = "OBD DEMO"; }
  else { $("#stObd .dot").className = "dot " + (st === "live" ? "on" : st === "noengine" ? "link" : "off");
    $("#stObd span").textContent = { live: "OBD LIVE", noengine: "OBD · ENGINE OFF", connecting: "OBD LINKING", reconnecting: "OBD RELINKING", off: "OBD OFF" }[st]; }
  $("#stGps .dot").className = "dot link"; $("#stGps span").textContent = src === "live" ? "GPS OFF" : "GPS SIM";
  $("#stDemo").hidden = src === "live";
  $$("#srcBtns button[data-src]").forEach(b => b.classList.toggle("on", b.dataset.src === src));
}
function clock() { const d = new Date(); $("#clock").textContent = d.toTimeString().slice(0, 5); }

/* ---------------- views ---------------- */
$$(".rail button").forEach(b => b.onclick = () => {
  $$(".rail button").forEach(x => x.classList.toggle("on", x === b));
  $$(".view").forEach(v => v.hidden = v.dataset.view !== b.dataset.view);
  if (b.dataset.view === "pretrip" && typeof pretrip !== "undefined") pretrip.rebuild();
});
$$("#skinBtns button").forEach(b => b.onclick = () => { prefs.skin = b.dataset.skin; savePrefs(); applyPrefs(); });
$$("#nightBtns button").forEach(b => b.onclick = () => { prefs.night = b.dataset.night; savePrefs(); applyPrefs(); });
$$("#scanBtns button").forEach(b => b.onclick = () => { prefs.scan = b.dataset.scan; savePrefs(); applyPrefs(); });
$("#testWarn").onclick = () => { armAudio(); chime("warn"); const sp = alertSpeech("trans", 1, 224); setTimeout(() => voice.alert(sp.full, sp.clip), 600); };
$("#testDanger").onclick = () => { armAudio(); chime("danger"); const sp = alertSpeech("trans", 2, 243); setTimeout(() => voice.alert(sp.full, sp.clip), 900); };
$("#testMsg").onclick = () => { armAudio(); say("Test message. This is how RAVEN sounds."); };

/* ---------------- demo controls ---------------- */
const sim = new DemoDrive();

/* ---------------- live OBDLink CX (Phase 1) ---------------- */
let src = "demo", link = null, linkWait = null, hadLive = false;
const bootSt = (t, er) => { const e = $("#bootSt"); e.textContent = t; e.classList.toggle("er", !!er); };
function makeLink() {
  if (link) return link;
  link = new ObdLink({ transport: new BleTransport(), log: m => console.log("[obd]", m),
    onState: (st, i) => {
      setStatus();
      if (st === "live" && i.reconnected) { say("Welcome back, Commander. Link restored.", "boot", true); if (greeted) voice.speak("Welcome back, Commander. Link restored."); }
      if (st === "live" && !hadLive) { hadLive = true; setTimeout(() => diag.scanLive(true), 4000); }
      if (st === "reconnecting" && i.n === 1) { say("Lost the OBD link. Reconnecting on my own; gauges show -- until it's back.", "warn", true); linkEvent("LOST", i.cause); }
      if (st === "live" && i.reconnected) linkEvent("BACK", `after ${Math.round(i.after / 1000)} s`);
      if (st === "live" && i.prev === "noengine") say("Engine's running. Gauges are live.", "", true);
      if (st === "noengine") say("Adapter is up, but the truck isn't answering. Engine off? I'll pick it up when it starts.", "", true);
      $("#srcNote").textContent = st === "live" ? `Live from ${i.name}. Trans, oil temp and oil pressure come from the truck's own CAN messages.` : $("#srcNote").textContent;
    } });
  return link;
}
// Link log (SYS > LINK LOG): every drop, with what RAVEN and the tablet were doing at that moment,
// so a pattern (mic open, voice playing, waiting on RAVEN) shows up after a drive. Kept on the tablet.
const LINKLOG = "rl-linklog-v1";
let linkLog = (() => { try { return JSON.parse(localStorage.getItem(LINKLOG)) || []; } catch { return []; } })();
function linkEvent(kind, cause) {
  const busy = [];
  if (kind === "LOST") {
    if (typeof raven !== "undefined" && raven.isBusy()) busy.push("waiting on RAVEN");
    if (typeof voice !== "undefined" && voice.isListening()) busy.push("mic open");
    if (typeof voice !== "undefined" && voice.isSpeaking()) busy.push("voice playing");
    if (document.visibilityState !== "visible") busy.push("app in background");
    if (!busy.length) busy.push("RAVEN idle");
  }
  linkLog.push({ t: Date.now(), kind, cause: cause || "", ctx: busy.join(", ") });
  linkLog = linkLog.slice(-40);
  try { localStorage.setItem(LINKLOG, JSON.stringify(linkLog)); } catch {}
  renderLinkLog();
}
function renderLinkLog() {
  const el = $("#linkLog"); if (!el) return;
  const drops = linkLog.filter(e => e.kind === "LOST");
  const since = Date.now() - 86400000, today = drops.filter(e => e.t > since).length;
  $("#linkLogSum").textContent = drops.length ? `${today} drop${today === 1 ? "" : "s"} in the last 24 h · ${drops.length} logged` : "No drops logged.";
  el.textContent = linkLog.slice(-8).reverse().map(e => `${new Date(e.t).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" })}  ${e.kind}  ${e.cause}${e.ctx ? " · " + e.ctx : ""}`).join("\n");
}
async function pickOrRemembered(showAll) {
  if (!showAll) { const devs = await BleTransport.remembered(); const d = devs.find(x => /obd/i.test(x.name || "")) || devs[0]; if (d) return d; }
  return BleTransport.pick(showAll);
}
// Connect to the CX. Needs a tap the first time (Bluetooth picker); later the remembered adapter connects without one.
async function goLive({ device, showAll } = {}) {
  if (!BleTransport.supported()) { bootSt("NO BLUETOOTH IN THIS BROWSER · USE CHROME ON THE TABLET", true); return false; }
  if (src !== "live") { src = "live"; resetGauges(); swapTrip(true); } makeLink(); setStatus();
  const run = (async () => {
    const d = device || await pickOrRemembered(showAll);
    bootSt("LINKING TO " + (d.name || "ADAPTER").toUpperCase() + "…");
    await link.connect(d); return true;
  })();
  linkWait = run.catch(() => false);
  try { await run; bootSt("LINK UP · " + link.t.name.toUpperCase()); return true; }
  catch (e) {
    bootSt(e.name === "NotFoundError" ? "NO ADAPTER PICKED · TAP TO TRY AGAIN" : "LINK FAILED · " + e.message.toUpperCase(), true);
    if (link.state === "connecting") link.set("off"); return false;
  }
}
function goDemo() { if (link) link.close(); if (src === "live") swapTrip(false); src = "demo"; resetGauges(); setStatus(); }
// Demo miles, peaks and alerts never count toward a real trip: set the real one aside during a demo, and bring it back.
let realTrip = null;
function swapTrip(toLive) {
  if (!toLive) realTrip = { tripMi, tripStart, tripPeak, tripAlerts };
  const t = toLive && realTrip || { tripMi: 0, tripStart: Date.now(), tripPeak: 0, tripAlerts: 0 };
  ({ tripMi, tripStart, tripPeak, tripAlerts } = t);
}
// new data source: start the sparklines, rate of rise and alert levels fresh
function resetGauges() { for (const k in GAUGES) { const g = GAUGES[k]; g.hist = []; g.level = 0; g.preWarned = false; } $("#alert").hidden = true; current = null; }
$("#bootGo").onclick = async () => {
  if (src === "live" && link && ["live", "noengine"].includes(link.state)) { $("#boot").hidden = true; return; }
  $("#bootGo").disabled = true; const ok = await goLive(); $("#bootGo").disabled = false;
  if (ok) $("#boot").hidden = true;
};
$("#bootDemo").onclick = () => { goDemo(); $("#boot").hidden = true; };
$$("#srcBtns button[data-src]").forEach(b => b.onclick = async () => { if (b.dataset.src === "demo") goDemo(); else if (!(link && ["live", "noengine", "connecting", "reconnecting"].includes(link.state))) await goLive(); setStatus(); });
$("#srcDisc").onclick = () => { if (link) link.close(); setStatus(); };
$("#srcOther").onclick = () => goLive({ showAll: true });
// After a restart: if Chrome remembers the CX, link up straight away; the tap is then only needed for sound.
(async () => {
  if (!BleTransport.supported()) { bootSt("NO BLUETOOTH IN THIS BROWSER · DEMO ONLY", true); $("#bootGo").textContent = "START DEMO"; $("#bootGo").onclick = () => $("#bootDemo").click(); return; }
  const devs = await BleTransport.remembered(); const d = devs.find(x => /obd/i.test(x.name || ""));
  if (!d) return;
  $("#bootGo").textContent = "TAP TO WAKE RAVEN";
  goLive({ device: d });
})();
const EMPTY = { spd: null, rpm: null, load: null, trans: null, cool: null, volts: null, fuel: null, iat: null, oil: null, oilP: null };
function liveSample() { const s = { ...EMPTY, gear: "--", ...link.sample(), phase: "LIVE", simT: performance.now() / 1000 }; if (s.odo) maint.syncOdo(s.odo); return s; }
$("#brand").onclick = () => { $("#demoCtl").hidden = !$("#demoCtl").hidden; };
function markSpeed() { $$("#speedBtns button").forEach(b => b.classList.toggle("on", +b.dataset.x === sim.x)); }
$$("#speedBtns button").forEach(b => b.onclick = () => { sim.x = +b.dataset.x; markSpeed(); });
$$("#jumpBtns button").forEach(b => b.onclick = () => { sim.jump(b.dataset.jump); if (b.dataset.jump === "0") { tripMi = 0; } });

/* ---------------- main loop ---------------- */
let last = performance.now(), tripMi = 0, acc = 0, lastSample = null, diagAcc = 0, tripStart = Date.now(), tripPeak = 0, tripAlerts = 0;
const maint = initMaint({ root: $(".view.maint"), say, chime });
// Tap ODO on the DASH to correct it (opens the MAINT odometer form).
$("#odo").parentElement.onclick = () => { $(".rail button[data-view=maint]")?.click(); maint.editOdo(); };
$("#linkLogClear").onclick = () => { linkLog = []; try { localStorage.removeItem(LINKLOG); } catch {} renderLinkLog(); };
renderLinkLog();
const diag = initDiag({ root: $(".view.diag"), getSample: () => lastSample, say, chime,
  liveLink: () => (src === "live" && link && link.state === "live" ? link : null) });
const tripLog = initLog({ root: $(".view.log"), maint, say, chime,
  getTrip: () => ({ miles: tripMi, startedAt: tripStart, peakTrans: tripPeak, alerts: tripAlerts }),
  resetTrip: () => { tripMi = 0; tripStart = Date.now(); tripPeak = 0; tripAlerts = 0; } });
const pretrip = initPretrip({ root: $(".view.pretrip"), getSample: () => lastSample, maint, diag, say, chime });
const KIND_NOTE = {
  truck: "truck: a question about the truck, its readings, codes, service or trip",
  web: "outside: general knowledge or the outside world, not this truck's data",
  chat: "conversation: talk, thanks, an acknowledgement or banter, not a question to look up",
};
function ravenContext(kind = "truck") {
  const s = lastSample || {}; const c = diag.getCodes(); const m = maint.getStatus(); const r = n => (n == null ? "?" : Math.round(n));
  const due = m.items.filter(i => i.st !== "ok").map(i => `${i.name}: ${i.st}${i.left != null ? ` (${Math.round(i.left)} mi)` : ""}`);
  return [
    `REQUEST TYPE (the app's guess from his words; overrule it if it's clearly wrong): ${KIND_NOTE[kind] || KIND_NOTE.truck}`,
    "",
    "LIVE READINGS:",
    `DATA SOURCE: ${$("#stObd span").textContent.includes("DEMO") ? "DEMO (simulated drive, not the real truck)" : "LIVE OBD"}`,
    `Time: ${new Date().toLocaleString()}`,
    `Speed ${r(s.spd)} mph, RPM ${r(s.rpm)}, gear ${s.gear ?? "?"}, load ${r(s.load)}%`,
    `Trans ${r(s.trans)}°F (warn 220, danger 240), coolant ${r(s.cool)}°F, oil ${r(s.oil)}°F, intake ${r(s.iat)}°F`,
    `Oil pressure ${r(s.oilP)} psi. Battery ${s.volts?.toFixed ? s.volts.toFixed(1) : "?"} V, fuel ${r(s.fuel)}%. Tire pressures: not available (no TPMS on the OBD port).`,
    src === "live" ? `OBD link: ${link?.state}. "?" means no reading right now. This is the real truck: anything earlier in the conversation about demo data is out of date.` : null,
    `Trip: ${tripMi.toFixed(1)} mi, peak trans ${r(tripPeak)}°F, ${tripAlerts} alerts. ${s.odo ? `Odometer ${Math.round(s.odo)} (read from the truck)` : `Odometer ~${Math.round(maint.getOdo() + tripMi)} (MAINT number plus miles driven)`}`,
    src === "live" && !c.live ? "Codes: not read from the truck yet" : `Codes: stored ${c.stored.join(", ") || "none"}; pending ${c.pending.join(", ") || "none"}; MIL ${c.mil ? "on" : "off"}`,
    `Maintenance${m.sample ? " (SAMPLE data, baseline not imported)" : ""}: ${due.join("; ") || "nothing due"}`,
    `Open issues: ${(m.issues || []).map(i => i.item || i).join("; ") || "none"}`,
    "",
    "THIS TRUCK (from the baseline imported on the tablet, plus logged service):",
    maint.getProfile(),
    "",
    TRUCK_NOTES,
  ].filter(x => x != null).join("\n");
}
const raven = initRaven({ say, chime, online, getContext: ravenContext, onQueue: n => { ravenQ = n; updateNet(); },
  // After she finishes speaking, keep the mic open a few seconds so Commander can reply without TALK.
  onAnswer: async a => { const spoke = await voice.speak(a); if (spoke && prefs.follow !== "0") setTimeout(() => voice.listen({ followUp: true, ms: 7000 }), 250); },
  // Server-side maintenance switch: hide RAVEN's talk button; local alerts carry on.
  onMaint: on => document.body.classList.toggle("raven-maint", on),
  // Her link to the server changed: show it, and say the reason in the log.
  onLink: l => { const was = ravenLink.ok, kind = ravenLink.kind; ravenLink = { ...l }; updateNet();
    if (l.ok && was === false) say("I'm back in touch with my server, Commander.", "boot", true);
    if (l.ok === false && greeted && (was !== false || kind !== l.kind)) say(l.why, "warn", true); },
  onFail: m => voice.speak(m),
  // A filler line covers the wait while she thinks, matched to what was asked (none for conversation).
  onThinking: (on, kind) => { $("#ai").classList.toggle("thinking", on); clearTimeout(fillerT);
    if (on) { clearInterval(typing); const m = $("#aiMsg"); m.className = "msg analyzing"; m.textContent = { truck: "ANALYZING TRUCK DATA", web: "LOOKING INTO IT" }[kind] || "…";
      fillerT = setTimeout(() => { if ($("#ai").classList.contains("thinking")) voice.filler(kind); }, 500); } } });
let fillerT = null;
const voice = initVoice({ raven, prefs, savePrefs, say, chime,
  onListen: (on, follow) => { $("#ai").classList.toggle("listening", on); if (on) { clearInterval(typing); const m = $("#aiMsg"); m.className = "msg analyzing"; m.textContent = follow ? "LISTENING… GO AHEAD, COMMANDER" : "LISTENING…"; }
    else { const m = $("#aiMsg"); if (/^LISTENING/.test(m.textContent) && history.length) { const h = history[history.length - 1]; m.className = "msg " + h.cls; m.textContent = h.text; } } },
  onHeard: (t, final) => { const m = $("#aiMsg"); m.className = "msg heard"; m.textContent = (final ? "› " : "") + t; } });
$("#aiMic").onclick = e => { e.stopPropagation(); armAudio(); voice.listen(); };
function voiceBtns() { $$("#voiceBtns button").forEach(b => b.classList.toggle("on", b.dataset.voice === (prefs.voice || "tablet"))); }
$$("#voiceBtns button").forEach(b => b.onclick = () => { prefs.voice = b.dataset.voice; savePrefs(); voiceBtns(); if (prefs.voice !== "off") voice.speak(prefs.voice === "raven" ? "RAVEN voice online." : "Tablet voice online."); if (prefs.voice === "raven") setTimeout(() => voice.warmClips(ALERT_CLIPS()), 3000); });
voiceBtns();
function followBtns() { $$("#followBtns button").forEach(b => b.classList.toggle("on", b.dataset.follow === (prefs.follow === "0" ? "0" : "1"))); }
$$("#followBtns button").forEach(b => b.onclick = () => { prefs.follow = b.dataset.follow; savePrefs(); followBtns(); });
followBtns();
setTimeout(() => voice.warmClips(ALERT_CLIPS()), 8000);
/* ---------------- start-up greeting ----------------
   Browsers only allow sound after the first tap, so RAVEN greets on the first touch.
   It checks the systems for real and names anything that isn't right (up to three things). */
async function greet() {
  if (src === "live" && linkWait) await Promise.race([linkWait, new Promise(r => setTimeout(r, 20000))]);
  const h = new Date().getHours();
  const hello = `Good ${h >= 4 && h < 12 ? "morning" : h < 17 ? "afternoon" : "evening"} Commander.`;
  const issues = [];
  const alerting = Object.entries(GAUGES).filter(([, g]) => g.level).sort((a, b) => b[1].level - a[1].level);
  const KEY = { oilp: "oilP" };
  for (const [k, g] of alerting) { const v = lastSample?.[KEY[k] || k]; issues.push(`${SPOKEN[k]} ${g.level === 2 ? "danger" : "warning"}, ${v != null ? v.toFixed(g.dec || 0) : "?"}${g.unit}.`); }
  if (src === "live" && !["live", "noengine"].includes(link?.state)) issues.push("No OBD link yet. Tap OBDLINK CX in SYS to connect.");
  if (!online()) issues.push("No signal. I'm running offline; local alerts are active.");
  else if (!raven.ready()) issues.push("My link isn't set up. Add it in SYS.");
  else { const hz = await raven.health(); if (!hz) issues.push(`I can't reach my server. ${raven.link().why} Local alerts are active.`); else if (hz.maintenance) issues.push("My server is in maintenance mode. Local alerts are active."); else if ((prefs.voice || "tablet") === "raven" && !hz.voice) issues.push("My voice isn't set up on the server, so I'm using the tablet voice."); }
  const demo = src !== "live";
  const c = diag.getCodes(); const nCodes = !c.live ? 0 : c.stored.length + c.pending.length; // demo codes aren't the truck's
  if (nCodes) issues.push(`${nCodes} trouble code${nCodes > 1 ? "s" : ""} on file.`);
  const over = maint.getStatus().items.filter(i => i.st === "overdue").length;
  if (over) issues.push(`${over} service item${over > 1 ? "s" : ""} overdue.`);
  let msg;
  if (!issues.length) msg = `${hello} ${demo ? "" : "Link established. "}All systems online and standing by.${demo ? " Running on demo data." : ""}`;
  else msg = `${hello} ${demo ? "Demo data active. " : ""}${issues.slice(0, 3).join(" ")}${issues.length > 3 ? ` Plus ${issues.length - 3} more in the log.` : ""} Standing by.`;
  say(msg, issues.length ? "warn" : "boot", true); voice.speak(msg);
  if (issues.length > 3) issues.slice(3).forEach(i => say(i, "warn", true));
}
// Greet on the first full tap (click), which is what Android counts as permission to play sound;
// a finger-down alone isn't. unlock() runs inside the tap so the spoken greeting can follow later.
let greeted = false;
// On the boot screen, wait for CONNECT or DEMO: a stray tap there used to greet with "Demo data active".
addEventListener("click", e => { voice.unlock(); if (greeted || (src !== "live" && !$("#boot").hidden && !e.target.closest?.("#bootGo, #bootDemo"))) return; greeted = true; if (!e.target.closest?.("#aiMic")) setTimeout(greet, 150); }, true);
addEventListener("online", () => voice.warmClips(ALERT_CLIPS()));
$("#aiSend").onclick = () => { const i = $("#aiInput"); raven.ask(i.value); i.value = ""; };
$("#aiInput").addEventListener("keydown", e => { if (e.key === "Enter") $("#aiSend").click(); });
{ const c = raven.getConfig(); $("#rvUrl").value = c.url; $("#rvToken").placeholder = c.hasToken ? "saved · type to replace" : "paste device token"; }
$("#rvSave").onclick = async () => {
  const t = $("#rvToken").value.trim(); const c = raven.getConfig();
  raven.setConfig($("#rvUrl").value, t || (c.hasToken ? undefined : ""));
  $("#rvToken").value = ""; $("#rvToken").placeholder = raven.getConfig().hasToken ? "saved · type to replace" : "paste device token";
  $("#rvStatus").textContent = "Testing…"; $("#rvStatus").textContent = await raven.test(); raven.flush();
};
$("#rvForget").onclick = () => { raven.forget(); $("#rvStatus").textContent = "Conversation cleared. RAVEN starts fresh."; };
const ODO0 = 148213;
function frame(now) {
  const dt = Math.min(.25, (now - last) / 1000); last = now; acc += dt;
  const s = src === "live" && link ? liveSample() : sim.step($("#boot").hidden ? dt : 0); lastSample = s; diagAcc += dt;
  if (diagAcc >= .5) { diagAcc = 0; diag.update(!$(".view.diag").hidden); pretrip.update(!$(".view.pretrip").hidden); tripLog.update(!$(".view.log").hidden); }
  tripMi += (s.spd || 0) * (dt * (src === "live" ? 1 : sim.x)) / 3600; if (s.trans > tripPeak) tripPeak = s.trans;
  setRpm(s.rpm || 0);
  if (acc >= .25) { // tiles at 4 Hz
    acc = 0;
    setGear(s); $("#spd").textContent = s.spd == null ? "--" : Math.round(s.spd);
    $("#load").textContent = s.load == null ? "--" : Math.round(s.load); $("#loadBar").style.width = Math.max(0, Math.min(100, s.load || 0)) + "%";
    $("#odo").textContent = Math.floor(s.odo || (maint.getOdo() + tripMi)).toLocaleString("en-US");
    $("#stTrip").textContent = `TRIP ${tripMi.toFixed(1)} MI`;
    $("#demoPhase").textContent = s.phase;
    updateGauge("trans", s.trans, s.simT); updateGauge("cool", s.cool, s.simT); updateGauge("volts", s.volts, s.simT);
    updateGauge("fuel", s.fuel, s.simT); updateGauge("oilp", s.oilP, s.simT, s.rpm > 400); updateGauge("oil", s.oil, s.simT);
    for (const k in GAUGES) drawSpark(GAUGES[k]);
  }
  requestAnimationFrame(frame);
}

/* ---------------- boot ---------------- */
applyPrefs(); setStatus(); updateNet(); clock(); setInterval(clock, 5000); markSpeed();
setStatus();
say("R.A.V.E.N. online · Real-time Advisory Vehicle Engine Network. Standing by.", "boot", true);
setTimeout(() => { if (history.length < 2 && src === "demo" && $("#boot").hidden) say("Demo drive running. Tap RIG//LINK for demo controls, or tap here to talk to RAVEN.", "", true); }, 4200);
raven.health().then(j => { if (j) raven.flush(); }); // check her server at launch, so the badge is right before the first tap
requestAnimationFrame(frame);
async function wake() { try { if ("wakeLock" in navigator && document.visibilityState === "visible") await navigator.wakeLock.request("screen"); } catch {} }
wake(); document.addEventListener("visibilitychange", wake);

/* ---------------- install as app + offline ---------------- */
if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
