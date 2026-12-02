// LOG: trips and work mileage. Trips are recorded automatically; you tag
// them Work or Personal with a purpose. Exports an IRS-style CSV.
// Everything stays on this device.

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const KEY = "rl-log-v1";
const PURPOSES = ["Job site visit", "Client meeting", "Supply run", "Field survey", "Equipment haul"];
const SHORT = { "Job site visit": "SITE VISIT", "Client meeting": "CLIENT", "Supply run": "SUPPLY RUN", "Field survey": "SURVEY", "Equipment haul": "HAUL" };

function sampleTrips() {
  const day = 864e5, now = Date.now(), d = n => new Date(now - n * day).toISOString();
  const t = (n, from, to, mi, tag, purpose, odo) => ({ id: "s" + n, sample: true, start: d(n), end: d(n), from, to, miles: mi, tag, purpose, odoStart: odo, odoEnd: odo + mi, peakTrans: 170 + Math.round(mi / 4), alerts: 0 });
  return [
    t(1, "Shop", "North ridge job site", 46.2, "work", "Job site visit", 115880),
    t(2, "Home", "Shop", 8.4, "work", "Equipment haul", 115871),
    t(3, "Home", "Hardware store", 6.1, null, "", 115865),
    t(4, "Shop", "Client office", 21.7, "work", "Client meeting", 115820),
    t(5, "Home", "Trailhead", 38.9, "personal", "", 115781),
    t(6, "Shop", "Lumber yard", 12.3, "work", "Supply run", 115760),
  ];
}
function load() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } }
function save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch {} }

export function initLog({ root, getTrip, resetTrip, maint, say, chime }) {
  let d = load() || { trips: sampleTrips(), rate: 0.70, places: ["Home", "Shop"] };
  let filter = "all", sel = null, curTag = null, curPurpose = "", curTo = "";
  const persist = () => save(d);

  root.innerHTML = `
    <div class="lg-left tile"><div class="dg-tabs lg-tabs" id="lgTabs"></div><div class="lg-list" id="lgList"></div></div>
    <div class="lg-cur tile" id="lgCur"></div>
    <div class="lg-sum tile" id="lgSum"></div>`;

  const year = new Date().getFullYear();
  const ytd = () => d.trips.filter(t => new Date(t.start).getFullYear() === year);
  const fmtMi = n => n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const when = iso => { const t = new Date(iso); return t.toLocaleDateString("en-US", { month: "short", day: "numeric" }).toUpperCase() + " " + t.toTimeString().slice(0, 5); };

  function renderTabs() {
    const un = d.trips.filter(t => !t.tag).length;
    const tabs = [["all", "ALL"], ["work", "WORK"], ["untagged", `UNTAGGED${un ? " · " + un : ""}`]];
    $("#lgTabs", root).innerHTML = tabs.map(([k, n]) => `<button data-f="${k}" class="${k === filter ? "on" : ""}">${n}</button>`).join("");
    $$("#lgTabs button", root).forEach(b => b.onclick = () => { filter = b.dataset.f; render(); });
  }
  function renderList() {
    const list = d.trips.filter(t => filter === "all" || (filter === "work" ? t.tag === "work" : !t.tag));
    $("#lgList", root).innerHTML = (list.length ? list.map(t => `
      <div class="lg-trip ${t.tag || "none"} ${sel === t.id ? "on" : ""}" data-id="${t.id}">
        <div class="lt-top"><span class="lt-when">${when(t.start)}</span><span class="lt-mi">${fmtMi(t.miles)} MI</span></div>
        <div class="lt-route">${esc(t.from)} → ${esc(t.to)}</div>
        <div class="lt-bot">
          <span class="lt-tag">${t.tag ? t.tag.toUpperCase() : "UNTAGGED"}</span><span class="lt-p">${esc(t.purpose || (t.tag === "work" ? "Add a purpose" : ""))}</span>
          ${t.tag ? "" : `<span class="lt-btns"><button data-tag="work">WORK</button><button data-tag="personal">PERSONAL</button></span>`}
        </div>
      </div>`).join("") : `<p class="empty">No trips here.</p>`) + (d.trips.some(t => t.sample) ? `<p class="hint lg-samp">Sample trips shown. They clear when you save your first real trip.</p>` : "");
    $$(".lg-trip", root).forEach(el => {
      el.onclick = e => { if (e.target.dataset.tag) return; sel = sel === el.dataset.id ? null : el.dataset.id; render(); };
      $$("[data-tag]", el).forEach(b => b.onclick = () => { const t = d.trips.find(x => x.id === el.dataset.id); t.tag = b.dataset.tag; if (t.tag === "work" && !t.purpose) t.purpose = "Job site visit"; persist(); render(); chime("msg"); });
    });
  }
  function renderCur() {
    $("#lgCur", root).innerHTML = `
      <div class="dg-title"><span class="lbl">CURRENT TRIP</span><span class="state lg-live">● RECORDING</span></div>
      <div class="lc-stats" id="lcStats"></div>
      <div class="lc-route"><span class="lbl">FROM</span><span>${esc(d.places[0] || "Start")}</span><span class="lbl">TO</span>
        <input id="lcTo" placeholder="Destination" value="${esc(curTo)}" list="lgPlaces"><datalist id="lgPlaces">${d.places.map(p => `<option value="${esc(p)}">`).join("")}</datalist></div>
      <div class="pt-chips"><button data-ct="work" class="${curTag === "work" ? "on" : ""}">WORK</button><button data-ct="personal" class="${curTag === "personal" ? "on" : ""}">PERSONAL</button></div>
      <div class="pt-chips lc-purp" ${curTag === "work" ? "" : "hidden"}>${PURPOSES.map(p => `<button data-p="${esc(p)}" class="${curPurpose === p ? "on" : ""}">${SHORT[p]}</button>`).join("")}</div>
      <div class="row lc-btns"><button class="dg-btn on" id="lcEnd">END + SAVE TRIP</button></div>
      <p class="hint" id="lcOdo"></p>`;
    updateCur();
    $("#lcTo", root).onchange = e => { curTo = e.target.value; };
    $$("[data-ct]", root).forEach(b => b.onclick = () => { curTag = curTag === b.dataset.ct ? null : b.dataset.ct; if (curTag === "work" && !curPurpose) curPurpose = PURPOSES[0]; renderCur(); });
    $$("[data-p]", root).forEach(b => b.onclick = () => { curPurpose = b.dataset.p; renderCur(); });
    $("#lcEnd", root).onclick = endTrip;
  }
  function updateCur() {
    const t = getTrip(); const mins = Math.round((Date.now() - t.startedAt) / 60000); const odo0 = maint.getOdo();
    const st = $("#lcStats", root); if (!st) return;
    st.innerHTML = `<div><span class="lbl">MILES</span><b>${fmtMi(t.miles)}</b></div>
        <div><span class="lbl">TIME</span><b>${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, "0")}</b></div>
        <div><span class="lbl">PEAK TRANS</span><b class="${t.peakTrans >= 220 ? "w" : ""}">${Math.round(t.peakTrans)}°</b></div>
        <div><span class="lbl">ALERTS</span><b class="${t.alerts ? "w" : ""}">${t.alerts}</b></div>`;
    $("#lcOdo", root).textContent = `ODO ${Math.round(odo0).toLocaleString("en-US")} → ${Math.round(odo0 + t.miles).toLocaleString("en-US")} · saving adds these miles to MAINT`;
  }
  function endTrip() {
    const t = getTrip(); if (t.miles < 0.1) { say("Nothing to save yet. Drive a little first (try 12× in the demo controls).", "", true); return; }
    curTo = $("#lcTo", root).value.trim() || curTo || "Unnamed stop";
    const odoStart = maint.getOdo();
    if (d.trips.some(x => x.sample)) d.trips = d.trips.filter(x => !x.sample);
    d.trips.unshift({ id: "t" + Date.now(), start: new Date(t.startedAt).toISOString(), end: new Date().toISOString(), from: d.places[0] || "Start", to: curTo,
      miles: Math.round(t.miles * 10) / 10, tag: curTag, purpose: curTag === "work" ? curPurpose : "", odoStart, odoEnd: odoStart + t.miles, peakTrans: Math.round(t.peakTrans), alerts: t.alerts });
    if (!d.places.includes(curTo)) d.places.push(curTo);
    maint.addMiles(t.miles); persist(); resetTrip();
    say(`Trip saved: ${fmtMi(t.miles)} mi to ${curTo}${curTag ? ", tagged " + curTag : ". Tag it Work or Personal in the list"}.`); chime("msg");
    curTag = null; curPurpose = ""; curTo = ""; render();
  }
  function renderSum() {
    const y = ytd(); const work = y.filter(t => t.tag === "work").reduce((a, t) => a + t.miles, 0), pers = y.filter(t => t.tag === "personal").reduce((a, t) => a + t.miles, 0);
    const un = y.filter(t => !t.tag).reduce((a, t) => a + t.miles, 0), total = work + pers + un; const pct = total ? work / total : 0;
    $("#lgSum", root).innerHTML = `
      <div class="dg-title"><span class="lbl">${year} MILEAGE</span><span class="state">${d.trips.some(t => t.sample) ? "SAMPLE DATA" : "ON THIS DEVICE"}</span></div>
      <div class="ls-bar"><b class="w" style="width:${pct * 100}%"></b><b class="p" style="width:${total ? pers / total * 100 : 0}%"></b></div>
      <div class="ls-grid">
        <div><span class="lbl">WORK</span><b class="w">${fmtMi(work)}</b></div>
        <div><span class="lbl">PERSONAL</span><b>${fmtMi(pers)}</b></div>
        <div><span class="lbl">UNTAGGED</span><b class="${un ? "u" : ""}">${fmtMi(un)}</b></div>
        <div><span class="lbl">WORK SHARE</span><b>${Math.round(pct * 100)}%</b></div>
      </div>
      <div class="ls-rate"><span class="lbl">RATE $/MI</span><input id="lsRate" inputmode="decimal" value="${d.rate.toFixed(3)}"><span class="ls-ded">≈ $${(work * d.rate).toLocaleString("en-US", { maximumFractionDigits: 0 })} at this rate</span></div>
      <div class="row lc-btns"><button class="dg-btn" id="lsCsv">EXPORT IRS CSV</button><button class="dg-btn" disabled title="Phase 2">EMAIL LOG · PHASE 2</button></div>
      <p class="hint">Check the current IRS standard mileage rate on irs.gov and set it here. Each row records date, destination, business purpose and miles, logged at the time of the trip.</p>`;
    $("#lsRate", root).onchange = e => { const v = parseFloat(e.target.value); if (v > 0 && v < 5) { d.rate = v; persist(); } renderSum(); };
    $("#lsCsv", root).onclick = exportCsv;
  }
  function exportCsv() {
    const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [["Date", "Start time", "End time", "Start location", "Destination", "Business purpose", "Category", "Odometer start", "Odometer end", "Miles"]];
    for (const t of [...ytd()].reverse()) rows.push([t.start.slice(0, 10), new Date(t.start).toTimeString().slice(0, 5), new Date(t.end).toTimeString().slice(0, 5), t.from, t.to, t.purpose, t.tag || "untagged", Math.round(t.odoStart), Math.round(t.odoEnd), t.miles.toFixed(1)]);
    const work = ytd().filter(t => t.tag === "work").reduce((a, t) => a + t.miles, 0);
    rows.push([]); rows.push(["", "", "", "", "", "Total business miles", "", "", "", work.toFixed(1)]);
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([rows.map(r => r.map(q).join(",")).join("\r\n")], { type: "text/csv" }));
    a.download = `riglink-mileage-${year}.csv`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    say(`Exported ${ytd().length} trips, ${fmtMi(work)} business miles.`, "", true);
  }
  function render() { renderTabs(); renderList(); renderCur(); renderSum(); }
  function update(visible) { if (visible) updateCur(); }
  render();
  return { update, render };
}
