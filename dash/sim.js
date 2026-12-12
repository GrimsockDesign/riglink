// Demo drive for a 2016 Ram 1500 Hemi on 37s with 3.21 gears.
// A scripted loop: warm-up, town, highway, a long loaded climb that cooks
// the transmission, a cool-down stop, then cruise home. Values ease toward
// targets so they move like real sensors.

const PHASES = [
  { id: "warmup",  name: "WARM-UP",   dur: 60,  spd: 0,  rpm: 680,  load: 18, trans: 110, cool: 160, gear: "P" },
  { id: "town",    name: "TOWN",      dur: 120, spd: 28, rpm: 1500, load: 32, trans: 150, cool: 200, gear: "4", wobble: 14 },
  { id: "highway", name: "HIGHWAY",   dur: 120, spd: 64, rpm: 1750, load: 38, trans: 172, cool: 206, gear: "8" },
  { id: "climb",   name: "LONG CLIMB",dur: 210, spd: 44, rpm: 3100, load: 82, trans: 262, cool: 222, gear: "4", wobble: 4 },
  { id: "cool",    name: "COOL-DOWN", dur: 120, spd: 0,  rpm: 900,  load: 14, trans: 190, cool: 200, gear: "N" },
  { id: "cruise",  name: "CRUISE",    dur: 150, spd: 55, rpm: 1650, load: 30, trans: 175, cool: 204, gear: "7" },
];
const TOTAL = PHASES.reduce((a, p) => a + p.dur, 0);

// how fast each signal chases its target (per second)
const RATE = { spd: 0.35, rpm: 0.9, load: 0.8, trans: 0.012, cool: 0.03 };

export class DemoDrive {
  constructor() {
    this.t = 0; this.x = 1;
    this.s = { spd: 0, rpm: 700, load: 18, trans: 78, cool: 92, volts: 14.1, fuel: 61, iat: 64, oil: 120,
               tires: [40, 40, 41, 40], gear: "P" };
    this.tireLeak = 0;
  }
  phaseAt(t) { let a = 0; for (const p of PHASES) { if (t < a + p.dur) return { p, into: t - a }; a += p.dur; } return { p: PHASES[0], into: 0 }; }
  jump(where) {
    if (where === "0" || where === 0) { this.t = 0; Object.assign(this.s, { spd: 0, rpm: 700, trans: 78, cool: 92, tires: [40, 40, 41, 40] }); this.tireLeak = 0; return; }
    if (where === "climb") { this.t = PHASES.slice(0, 3).reduce((a, p) => a + p.dur, 0); Object.assign(this.s, { trans: 176, cool: 206, spd: 60 }); }
    if (where === "hot") { this.t = PHASES.slice(0, 3).reduce((a, p) => a + p.dur, 0) + 150; Object.assign(this.s, { trans: 233, cool: 219, spd: 44, rpm: 3000 }); }
    if (where === "lowtire") { this.tireLeak = 1; }
  }
  step(dtReal) {
    const dt = dtReal * this.x;
    this.t = (this.t + dt) % TOTAL;
    const { p, into } = this.phaseAt(this.t);
    const s = this.s;
    const wob = p.wobble ? Math.sin(this.t / 6) * p.wobble + Math.sin(this.t / 2.3) * p.wobble * 0.3 : 0;
    const ease = (k, target) => { s[k] += (target - s[k]) * Math.min(1, RATE[k] * dt); };
    ease("spd", Math.max(0, p.spd + wob));
    const rpmTarget = s.spd < 1 ? p.rpm : p.rpm + wob * 30 + (Math.random() - 0.5) * 60;
    ease("rpm", rpmTarget);
    ease("load", p.load + (Math.random() - 0.5) * 6);
    // trans heats much faster than it cools
    const tr = p.trans > s.trans ? RATE.trans * (p.id === "climb" ? 1.1 : 1) : RATE.trans * 0.7;
    s.trans += (p.trans - s.trans) * Math.min(1, tr * dt);
    ease("cool", p.cool);
    s.oil = s.oil + ((s.cool + 18) - s.oil) * Math.min(1, 0.01 * dt);
    s.oilP = Math.max(8, 16 + s.rpm * 0.012 - Math.max(0, s.oil - 180) * 0.08);
    s.iat = 64 + (s.spd < 5 ? 24 : 6) + Math.sin(this.t / 30) * 3;
    s.volts = 14.15 + Math.sin(this.t / 11) * 0.06;
    s.fuel = Math.max(4, s.fuel - s.spd * dt * 0.00009);
    if (this.tireLeak) { s.tires[3] = Math.max(31, s.tires[3] - 0.05 * dt); }
    s.tires = s.tires.map((v, i) => i === 3 && this.tireLeak ? v : v + (s.spd > 20 ? 0.0004 * dt : 0));
    s.gear = s.spd < 1 ? p.gear : p.gear;
    return { ...s, tires: [...s.tires], phase: p.name, simT: this.t };
  }
}
