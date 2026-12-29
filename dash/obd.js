// Live OBDLink CX link for the dash (Phase 1).
// Web Bluetooth -> STN2310 (ELM327 commands) -> 2016 Ram CAN 11/500.
// Standard PIDs for speed, rpm, load, coolant, volts, fuel, intake air.
// Oil temp, oil pressure and the odometer come from the truck's own broadcast CAN
// (decoded in Phase 0), read with a short passive listen.
// Trans temp and gear are asked of the transmission module (TCM, 7E1) with Mode 22 reads from the
// OBDb Ram-1500 dataset (github.com/OBDb/Ram-1500, CC BY-SA 4.0); both matched the cluster on the Dec 28 drive.
// Read-only: nothing here writes to a module or clears codes.

const SERVICES = [0xfff0, 0xffe0, 0x18f0, "e7810a71-73ae-499d-8c15-faa9aef0c3f2"];
const c2f = c => c * 9 / 5 + 32;
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Reject if a Bluetooth step hangs (Android Chrome can leave a GATT call waiting forever).
const within = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(what + " timed out")), ms))]);

// PID -> [sample key, decode(bytes)]
const PIDS = {
  "0D": ["spd", b => b[0] * 0.621371],
  "0C": ["rpm", b => (b[0] * 256 + b[1]) / 4],
  "04": ["load", b => b[0] * 100 / 255],
  "05": ["cool", b => c2f(b[0] - 40)],
  "42": ["volts", b => (b[0] * 256 + b[1]) / 1000],
  "2F": ["fuel", b => b[0] * 100 / 255],
  "0F": ["iat", b => c2f(b[0] - 40)],
};
const FAST = ["0D", "0C", "04"], SLOW = ["05", "42", "2F", "0F"];

// TCM Mode 22 reads (request 7E1). [DID, decode(bytes) -> values, slow?]
const GEARS = { 0x0: "N", 0xB: "R", 0xD: "P" };
const TCM = [
  ["5503", b => ({ gear: GEARS[b[0] & 15] ?? ((b[0] & 15) >= 1 && (b[0] & 15) <= 8 ? String(b[0] & 15) : undefined) }), false], // current gear
  ["04FE", b => ({ trans: c2f(b[0] - 40) }), true],   // ATF temp, °C = byte - 40 (matched the cluster within 2° on Dec 28)
];

// Broadcast CAN decodes (bytes 0-indexed in the data field).
const CAN = {
  // Odometer in 0.1 km, bytes 4-6 (matched the cluster to the mile on Dec 28). Byte 6 is its low byte: the old
  // "trans temp" decode read this counter, which is why it wandered.
  "310": d => ({ odo: ((d[4] << 16) | (d[5] << 8) | d[6]) / 10 * 0.621371 }),
  "2A0": d => ({ oil: c2f(d[3] - 40), oilP: d[2] * 4 * 0.145038 }), // oil temp, oil pressure (kPa -> psi)
  "180": d => ({ canCool: c2f(d[1] - 40) }),                    // coolant (cross-check for PID 05)
};
const STALE_MS = 10000;

const hexOnly = s => s.replace(/SEARCHING\.\.\./g, "").replace(/[^0-9A-Fa-f\r\n:]/g, "").toUpperCase();
function bytesAfter(resp, prefix) {
  for (const l of hexOnly(resp).split(/[\r\n]+/)) { const i = l.indexOf(prefix); if (i > -1) { const h = l.slice(i + prefix.length); const b = []; for (let k = 0; k + 1 < h.length; k += 2) b.push(parseInt(h.substr(k, 2), 16)); return b.length ? b : null; } }
  return null;
}
function dtcFrames(resp) {
  const lines = hexOnly(resp).split(/[\r\n]+/).map(l => l.trim()).filter(Boolean); const fr = []; let cur = null;
  for (const l of lines) { if (/^[0-9A-F]{3}$/.test(l)) { cur = ""; fr.push(cur); continue; } const m = l.match(/^([0-9A-F]):(.*)$/);
    if (m && cur !== null) { fr[fr.length - 1] += m[2]; continue; } cur = null; fr.push(l); }
  return fr;
}
export function decodeDtcs(resp, mode = "43") {
  const out = [];
  for (const f of dtcFrames(resp)) { const i = f.indexOf(mode); if (i < 0) continue; const h = f.slice(i + 2); const n = parseInt(h.substr(0, 2), 16);
    for (let k = 0; k < n && 2 + k * 4 + 4 <= h.length; k++) { const w = h.substr(2 + k * 4, 4); if (w === "0000") continue; const v = parseInt(w, 16);
      const c = "PCBU"[v >> 14] + ((v >> 12) & 3) + w.slice(1); if (!out.includes(c)) out.push(c); } }
  return out;
}

/* ---------- Web Bluetooth transport ---------- */
export class BleTransport {
  constructor() { this.buf = ""; this.waiter = null; this.dec = new TextDecoder(); this.onLost = null; this.onRx = e => this.onData(e.target.value); }
  static supported() { return !!navigator.bluetooth; }
  // Picker shows OBDLink adapters only; showAll lists every nearby device (other adapters).
  static async pick(showAll) {
    return navigator.bluetooth.requestDevice(showAll ? { acceptAllDevices: true, optionalServices: SERVICES }
      : { filters: [{ namePrefix: "OBDLink" }, { namePrefix: "OBDLINK" }], optionalServices: SERVICES });
  }
  // Adapters this site was allowed before (no picker, no tap). Empty where Chrome doesn't support it.
  static async remembered() {
    try { if (!navigator.bluetooth?.getDevices) return []; return await navigator.bluetooth.getDevices(); } catch { return []; }
  }
  get name() { return this.device?.name || "OBD adapter"; }
  async open(device) {
    if (this.device !== device) { this.device = device; device.addEventListener("gattserverdisconnected", () => this.onLost && this.onLost()); }
    let server;
    try { server = await within(device.gatt.connect(), 12000, "Bluetooth connect"); }
    catch (e) { try { device.gatt.disconnect(); } catch {} throw e; }
    let svc = null;
    for (const s of SERVICES) { try { svc = await server.getPrimaryService(s); break; } catch {} }
    if (!svc) throw new Error("No OBD service on " + this.name);
    const chars = await svc.getCharacteristics();
    this.rx = chars.find(c => c.properties.notify); this.tx = chars.find(c => c.properties.write || c.properties.writeWithoutResponse);
    if (!this.rx || !this.tx) throw new Error("Adapter is missing notify/write characteristics");
    // One listener only: Chrome can hand back the same characteristic after a reconnect, and a second
    // listener would feed every reply in twice.
    this.rx.removeEventListener("characteristicvaluechanged", this.onRx);
    this.rx.addEventListener("characteristicvaluechanged", this.onRx);
    await within(this.rx.startNotifications(), 8000, "Adapter notifications");
    this.buf = ""; this.waiter = null;
  }
  onData(v) {
    this.buf += this.dec.decode(v); const i = this.buf.indexOf(">");
    if (i > -1 && this.waiter) { const out = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1); const w = this.waiter; this.waiter = null; clearTimeout(w.t); w.res(out); }
  }
  send(cmd, timeout = 3000) {
    return new Promise(async (res, rej) => {
      this.buf = ""; this.waiter = { res, t: setTimeout(() => { this.waiter = null; res("TIMEOUT:" + this.buf); }, timeout) };
      const data = new TextEncoder().encode(cmd + "\r");
      try { await within(this.tx.properties.write ? this.tx.writeValueWithResponse(data) : this.tx.writeValueWithoutResponse(data), 2500, "Adapter write"); }
      catch (e) { if (this.waiter) clearTimeout(this.waiter.t); this.waiter = null; rej(e); }
    });
  }
  close() { try { this.device?.gatt.disconnect(); } catch {} }
}

/* ---------- the link ---------- */
// states: off · connecting · live · noengine (adapter up, truck not answering) · reconnecting
export class ObdLink {
  constructor({ transport, onState = () => {}, onEvent = () => {}, log = () => {} }) {
    this.t = transport; this.onState = onState; this.onEvent = onEvent; this.log = log;
    this.desync = false; this.dirty = false; this.resets = 0;
    this.v = {}; this.at = {}; this.state = "off"; this.gen = 0; this.ops = Promise.resolve(); this.userClosed = false; this.misses = 0;
    this.t.onLost = () => this.lost("Bluetooth dropped");
    this.lastReply = 0;
    // Watchdog: if the adapter stops answering without Bluetooth reporting a drop (a stalled link),
    // force a clean reconnect instead of sitting there with frozen gauges.
    setInterval(() => {
      if (!["live", "noengine"].includes(this.state) || this.userClosed) return;
      if (Date.now() - this.lastReply > 10000) { this.log("Adapter silent 10 s: forcing a reconnect"); this.lost("adapter stopped answering", true); }
    }, 2000);
  }
  set(state, extra = {}) { const prev = this.state; this.state = state; this.onState(state, { name: this.t.name, prev, ...extra }); }
  // One command, one reply. If a command timed out, its reply can still turn up late and be taken as the answer
  // to the next command, shifting every reply by one. So after a timeout, wait for stragglers before the next send.
  async q(cmd, timeout) {
    if (this.desync && cmd !== "") { this.desync = false; await sleep(400); }
    const r = await this.t.send(cmd, timeout);
    if (!r.startsWith("TIMEOUT:")) this.lastReply = Date.now(); else if (cmd !== "STM") this.desync = true;
    return r;
  }
  // Put the adapter back to the dash's settings. A CAN listen or TCM read switches settings (headers on, CAN
  // formatting off, TCM address) and switches them back; if a switch-back is lost, every later request fails
  // and the gauges blank while the link looks fine. Reset fixes that whatever state the adapter is in.
  async reset(why) {
    this.resets++; this.dirty = false; this.log("Adapter reset: " + why); this.onEvent("RESET", why);
    await this.q("ATI", 1000);   // stops a CAN listen if one is still running (any key does), otherwise harmless
    await sleep(600);              // let any late reply land and be dropped before ATZ
    await within(this.init(), 15000, "Adapter reset"); this.desync = false;
  }
  // Restore commands must answer OK; if not, reset before the next request.
  async must(cmd) { const r = await this.q(cmd); if (!/OK/.test(r)) { this.dirty = true; this.log(`${cmd} answered "${r.trim().slice(0, 30)}"`); } }
  // Battery voltage read by the adapter itself (works with the engine off). Charging voltage means the engine runs.
  async adapterVolts() { const m = (await this.q("ATRV", 1500)).match(/(\d+(\.\d+)?)\s*V/i); return m ? +m[1] : null; }
  // run one adapter conversation at a time (poll step, CAN listen, code read)
  op(fn) { const p = this.ops.then(fn); this.ops = p.catch(() => {}); return p; }

  async connect(device) {
    this.userClosed = false; this.set("connecting");
    await this.t.open(device); await this.init(); this.lastReply = Date.now(); this.set("live"); this.run();
  }
  async init() {
    await this.q("ATZ", 5000); for (const c of ["ATE0", "ATL0", "ATS0", "ATH0", "ATCAF1"]) await this.q(c);
    await this.q("ATSP6");   // the truck is ISO 15765-4 CAN 11/500: no protocol search, quick NO DATA with the engine off
    await this.q("ATCSM1");  // CAN listens stay silent (no ACKs from the adapter)
  }
  close() { this.userClosed = true; this.gen++; this.t.close(); this.set("off"); }

  // cause: what we saw ("Bluetooth dropped" or "adapter stopped answering"); hard: drop the Bluetooth link first.
  async lost(cause = "Bluetooth dropped", hard = false) {
    if (this.userClosed || this.state === "reconnecting" || this.state === "off") return;
    this.gen++; this.ops = Promise.resolve();
    const t0 = Date.now(); let n = 0;
    this.set("reconnecting", { n: 1, since: t0, cause, wasLive: true });
    if (hard) { this.t.close(); await sleep(1500); }
    while (!this.userClosed) {
      n++; if (n > 1) this.set("reconnecting", { n, since: t0, cause });
      await sleep(Date.now() - t0 < 60000 ? 3000 : 10000);   // quick tries for a minute, then every 10 s while the app stays open
      if (this.userClosed) return;
      try { await this.t.open(this.t.device); await within(this.init(), 20000, "Adapter start-up"); this.lastReply = Date.now(); this.misses = 0; this.dirty = false; this.desync = false;
        this.set("live", { reconnected: true, after: Date.now() - t0 }); this.run(); return; }
      catch (e) { this.log("Reconnect try " + n + ": " + e.message); this.t.close(); }   // drop the half-open link so a stuck try can't overlap the next
    }
  }

  async run() {
    const gen = ++this.gen; let n = 0, lastCan = 0;
    while (gen === this.gen) {
      n++;
      try {
        if (this.dirty) await this.op(() => this.reset("a settings switch-back was lost"));
        if (gen !== this.gen) return;
        await this.op(() => this.readPids(n % 4 === 1 ? FAST.concat(SLOW) : FAST, gen));
        if (gen !== this.gen) return;
        if (this.state === "live") await this.op(() => this.readTcm(n % 4 === 1, gen));
        if (gen !== this.gen) return;
        if (this.state === "live" && Date.now() - lastCan > 2500) { lastCan = Date.now(); await this.op(() => this.listenCan(gen)); }
      } catch (e) { this.log("Link error: " + e.message); if (gen === this.gen) await sleep(1000); }
      await sleep(this.state === "noengine" ? 3000 : 40);
    }
  }
  async readPids(list, gen) {
    let got = 0;
    for (const p of list) {
      if (gen !== this.gen) return;
      const b = bytesAfter(await this.q("01" + p, 1500), "41" + p);
      if (b) { const [k, f] = PIDS[p]; this.v[k] = f(b); this.at[k] = Date.now(); got++; }
    }
    if (got) { this.misses = 0; if (this.state === "noengine") this.set("live"); return; }
    if (gen !== this.gen) return;
    this.misses++;
    // Live, then suddenly no answers: first assume the adapter got into a bad state and reset it.
    if (this.state === "live" && this.misses === 1) { await this.reset("truck stopped answering"); return; }
    // Still nothing: engine off, or a link fault? The adapter reads battery voltage on its own; charging voltage
    // means the engine is running, so the truck should be answering: reconnect Bluetooth from scratch.
    if (this.misses >= 3 && (this.state === "live" || this.misses % 10 === 0)) {
      const v = await this.adapterVolts();
      // (At most 3 of these in 3 minutes, so a truck that really stays silent doesn't loop reconnects forever.)
      this.hardTries = (this.hardTries || []).filter(t => Date.now() - t < 180000);
      if (v != null && v >= 13.2 && this.hardTries.length < 3) { this.hardTries.push(Date.now()); this.lost(`no truck data with the engine running (${v.toFixed(1)} V)`, true); return; }
      if (this.state === "live") this.set("noengine", { volts: v });
    }
  }
  async readTcm(slowToo, gen) {
    await this.q("ATSH7E1");
    try {
      for (const [did, f, slow] of TCM) {
        if (gen !== this.gen) return;
        if (slow && !slowToo) continue;
        const b = bytesAfter(await this.q("22" + did, 1000), "62" + did);
        if (b) for (const [k, val] of Object.entries(f(b))) if (val != null && val === val) { this.v[k] = val; this.at[k] = Date.now(); }
      }
    } finally { await this.must("ATSH7DF"); }
  }
  async listenCan(gen) {
    await this.q("ATH1"); await this.q("ATCAF0"); await this.q("STFCP");
    for (const id of Object.keys(CAN)) await this.q(`STFAP ${id},7FF`);
    const r = await this.q("STM", 700);   // listens until the timeout, then a bare return stops the monitor
    if (r.startsWith("TIMEOUT:")) await this.q("", 1500);   // only if still listening: a bare return otherwise repeats the last command
    await this.q("STFCP"); await this.must("ATCAF1"); await this.must("ATH0");
    if (gen !== this.gen) return;
    for (const line of r.replace(/^TIMEOUT:/, "").toUpperCase().split(/[\r\n]+/)) {
      const l = line.replace(/\s/g, ""); if (!/^[0-9A-F]{5,19}$/.test(l)) continue;
      const dec = CAN[l.slice(0, 3)]; if (!dec) continue;
      const h = l.slice(3), d = []; for (let k = 0; k + 1 < h.length; k += 2) d.push(parseInt(h.substr(k, 2), 16));
      if (d.length < 7 && l.startsWith("310")) continue;
      if (l.startsWith("310") && !((d[4] << 16) | (d[5] << 8) | d[6])) continue;
      for (const [k, val] of Object.entries(dec(d))) { if (Number.isFinite(val)) { this.v[k] = val; this.at[k] = Date.now(); } }
    }
  }
  // Latest values, leaving out anything older than 10 s (engine off, link trouble) so the dash shows "--".
  sample() {
    const now = Date.now(), s = {};
    for (const k in this.v) if (now - this.at[k] < STALE_MS) s[k] = this.v[k];
    if (s.cool == null && s.canCool != null) s.cool = s.canCool;
    return s;
  }
  // Stored (03) and pending (07) codes from every module that answers. Read-only.
  readCodes() {
    return this.op(async () => ({ stored: decodeDtcs(await this.q("03", 5000)), pending: decodeDtcs(await this.q("07", 5000), "47"),
      monitors: bytesAfter(await this.q("0101", 3000), "4101") }));   // MIL + readiness (from the first module that answers, the PCM)
  }
}
