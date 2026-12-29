// RAVEN chat: talks to the RIG//LINK Cloudflare Worker (worker/raven-worker.js).
// The device stores only the Worker URL and its device token, never the Anthropic key.
// Questions asked with no signal are queued on the device and sent when back online.

import { classify } from "./intent.js";

const KEY = "rl-raven-v1";
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };

export function initRaven({ say, chime, online, getContext, onQueue, onThinking = () => {}, onAnswer = () => {}, onMaint = () => {}, onLink = () => {}, onFail = () => {} }) {
  const cfg = Object.assign({ url: "", token: "", queue: [], convo: [] }, load());
  // Questions wait here as { q, t }. Older builds saved bare text with no time and could leave them stuck for days.
  const QUEUE_MS = 15 * 60000;
  let dropped = cfg.queue.length;
  cfg.queue = cfg.queue.filter(x => x && x.q && Date.now() - x.t < QUEUE_MS); dropped -= cfg.queue.length;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch {} onQueue(cfg.queue.length); };
  let busy = false;

  const ready = () => !!(cfg.url && cfg.token);
  // An address typed without https:// would be read as a page on this site, so add it.
  const base = () => (/^https?:\/\//i.test(cfg.url) ? cfg.url : "https://" + cfg.url).replace(/\/+$/, "");

  /* ---- can she reach her server? ----
     navigator.onLine only says the tablet has joined a network, not that the internet or the Worker answers.
     link.ok: null = not checked yet, true, false. link.why: a short reason she can say and show. */
  const link = { ok: null, why: "", kind: "" };
  let retryT = null, tries = 0;
  function up() { clearTimeout(retryT); retryT = null; tries = 0; const was = link.ok; link.ok = true; link.why = link.kind = ""; if (was !== true) onLink(link); }
  function down(kind, why) { link.ok = false; link.kind = kind; link.why = why; onLink(link); retry(); }
  // While she's cut off, look again on our own: 10 s, 20 s, 40 s, then every minute. /health costs nothing.
  function retry() {
    if (retryT) return;
    retryT = setTimeout(async () => { retryT = null; if (await check(10000)) flush(); }, Math.min(60000, 10000 * 2 ** tries++));
  }
  // Does anything answer at this address? (HEAD isn't touched by the service worker, so the offline copy can't answer.)
  async function answers(url, init) {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 5000);
    try { await fetch(url, { cache: "no-store", ...init, signal: ctl.signal }); return true; } catch { return false; } finally { clearTimeout(to); }
  }
  // Turn a failed call into a cause.
  async function explain(e) {
    if (e.status === 401) return ["token", "My server doesn't accept this tablet's device token. Paste it again in SYS."];
    if (e.status) return ["error", `My server answered with an error (${e.message}).`];
    if (!navigator.onLine) return ["net", "No signal."];
    if (!(await answers("manifest.webmanifest", { method: "HEAD" }))) return ["net", "The tablet is on a network, but it has no internet."];
    if (e.name === "AbortError") return ["slow", "The internet works, but my server is too slow to answer."];
    if (await answers(base() + "/health", { mode: "no-cors" })) return ["crash", "The internet works, but my server is failing. Check the Worker in Cloudflare."];
    return ["server", "The internet works, but nothing answers at my server's address. Check the Worker URL in SYS."];
  }

  async function call(path, init = {}, ms = 45000) {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(base() + path, { ...init, signal: ctl.signal, headers: { "Authorization": "Bearer " + cfg.token, "Content-Type": "application/json" } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { const e = new Error(j.error || `HTTP ${r.status}`); e.code = j.code; e.status = r.status; if (j.code === "maintenance") onMaint(true); throw e; }
      up(); return j;
    } finally { clearTimeout(to); }
  }

  async function send(q, kind) {
    cfg.convo.push({ role: "user", content: q });
    cfg.convo = cfg.convo.slice(-20);
    const j = await call("/chat", { method: "POST", body: JSON.stringify({ messages: cfg.convo, context: getContext(kind) }) });
    cfg.convo.push({ role: "assistant", content: j.text });
    save();
    return j.text;
  }

  async function ask(q) {
    q = (q || "").trim(); if (!q) return;
    say("› " + q, "me", true);
    if (!ready()) { say("RAVEN isn't linked yet. Add the Worker URL and device token in SYS > RAVEN LINK."); return; }
    if (!online() || busy) { cfg.queue.push({ q, t: Date.now() }); save(); say(busy ? "One moment, still answering the last one. Queued." : `No signal. Queued (${cfg.queue.length}); I'll ask when we're back online.`); return; }
    const kind = classify(q); // truck | web | chat: picks the filler and tells RAVEN what kind of reply fits
    busy = true; onThinking(true, kind);
    try { const a = await send(q, kind); onThinking(false); say(a, "raven", true); onAnswer(a); }
    catch (e) {
      cfg.convo.pop();
      const [knd, why] = await explain(e);
      // The server said no (maintenance, limit, wrong token): don't queue it, or it would retry into the same wall.
      let m;
      if (e.status) { save(); if (e.status === 401) down(knd, why); m = `${e.code && e.status !== 401 ? e.message + "." : why} Local alerts are still active.`; }
      else { cfg.queue.push({ q, t: Date.now() }); save(); down(knd, why); m = `${why} I'll answer when I'm back.`; }
      say(m, "warn"); onFail(m);
    }
    finally { busy = false; onThinking(false); }
    if (link.ok) flush();
  }

  async function flush() {
    if (busy || !ready() || !online() || link.ok === false || !cfg.queue.length) return;
    const old = cfg.queue.filter(x => Date.now() - x.t >= QUEUE_MS).length;
    if (old) { cfg.queue = cfg.queue.slice(old); save(); say(`Dropped ${old} queued question${old > 1 ? "s" : ""} older than 15 minutes.`, "", true); if (!cfg.queue.length) return; }
    const item = cfg.queue.shift(), q = item.q; save();
    const kind = classify(q);
    busy = true; onThinking(true, kind);
    try { say("› " + q + " (queued)", "me", true); const a = await send(q, kind); onThinking(false); say(a, "raven", true); onAnswer(a); }
    catch (e) { cfg.convo.pop(); if (!e.status) cfg.queue.unshift(item); save(); busy = false; onThinking(false);
      if (e.status) say(`${e.message}. Dropped queued question: ${q}`, "warn", true); else down(...await explain(e)); return; }
    busy = false; flush();
  }

  async function test() {
    if (!ready()) return "Add both the Worker URL and the device token first.";
    try {
      const j = await call("/health"); onMaint(!!j.maintenance);
      if (j.maintenance) return `Linked, but RAVEN is in maintenance mode: ${j.maintenance}.`;
      const t = j.today || {};
      return `Linked. Worker is up (${j.model}${j.voice ? ", RAVEN voice ready" : ", no RAVEN voice yet"}). Today: ${t.chats ?? 0} questions, about $${(t.usd ?? 0).toFixed(2)}.`;
    }
    catch (e) { const [k, why] = await explain(e); down(k, why); return `Not linked. ${why}`; }
  }

  // RAVEN's voice: MP3 from the Worker's /speak route (ElevenLabs). Throws if not set up or offline.
  async function tts(text, ms = 15000) {
    if (!ready() || !online() || link.ok === false) throw new Error("offline"); // cut off: go straight to the tablet voice
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(base() + "/speak", { method: "POST", signal: ctl.signal, headers: { "Authorization": "Bearer " + cfg.token, "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
      if (!r.ok) { const j = await r.json().catch(() => ({})); const e = new Error(j.error || `HTTP ${r.status}`); e.code = j.code; if (j.code === "maintenance") onMaint(true); throw e; }
      return await r.blob();
    } finally { clearTimeout(to); }
  }

  // Worker check for the start-up greeting and the retries: { ok, voice, ... }, or null with the reason in link.why.
  // 8 s, not 3: the first call over a truck's LTE or hotspot can be slow without anything being wrong.
  async function check(ms = 8000) {
    if (!ready()) return null;
    try { const j = await call("/health", {}, ms); onMaint(!!j.maintenance); return j; }
    catch (e) { down(...await explain(e)); return null; }
  }

  function setConfig(url, token) { cfg.url = (url || "").trim(); if (token !== undefined) cfg.token = (token || "").trim(); save(); }
  function forget() { cfg.convo = []; save(); }

  onQueue(cfg.queue.length);
  if (dropped) save();
  addEventListener("online", async () => { if (await check()) flush(); });
  return { ask, flush, isBusy: () => busy, test, tts, health: check, link: () => link, setConfig, forget, ready, getConfig: () => ({ url: cfg.url, hasToken: !!cfg.token }), queued: () => cfg.queue.length };
}
