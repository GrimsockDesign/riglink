// RAVEN chat: talks to the RIG//LINK Cloudflare Worker (worker/raven-worker.js).
// The device stores only the Worker URL and its device token, never the Anthropic key.
// Questions asked with no signal are queued on the device and sent when back online.

import { classify } from "./intent.js";

const KEY = "rl-raven-v1";
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };

export function initRaven({ say, chime, online, getContext, onQueue, onThinking = () => {}, onAnswer = () => {}, onMaint = () => {} }) {
  const cfg = Object.assign({ url: "", token: "", queue: [], convo: [] }, load());
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch {} onQueue(cfg.queue.length); };
  let busy = false;

  const ready = () => !!(cfg.url && cfg.token);
  const base = () => cfg.url.replace(/\/+$/, "");

  async function call(path, init = {}) {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 45000);
    try {
      const r = await fetch(base() + path, { ...init, signal: ctl.signal, headers: { "Authorization": "Bearer " + cfg.token, "Content-Type": "application/json" } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { const e = new Error(j.error || `HTTP ${r.status}`); e.code = j.code; if (j.code === "maintenance") onMaint(true); throw e; }
      return j;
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
    if (!online() || busy) { cfg.queue.push(q); save(); say(busy ? "One moment, still answering the last one. Queued." : `No signal. Queued (${cfg.queue.length}); I'll ask when we're back online.`); return; }
    const kind = classify(q); // truck | web | chat: picks the filler and tells RAVEN what kind of reply fits
    busy = true; onThinking(true, kind);
    try { const a = await send(q, kind); onThinking(false); say(a, "raven", true); onAnswer(a); }
    catch (e) {
      cfg.convo.pop();
      // The server said no (maintenance, limit, bad request): don't queue it, or it would retry into the same wall.
      if (e.code) { save(); say(`${e.message}. Local alerts are still active.`, "warn"); }
      else { cfg.queue.push(q); save(); say(`Couldn't reach RAVEN (${e.name === "AbortError" ? "timed out" : e.message}). Queued to retry.`, "warn"); }
    }
    finally { busy = false; onThinking(false); }
    flush();
  }

  async function flush() {
    if (busy || !ready() || !online() || !cfg.queue.length) return;
    const q = cfg.queue.shift(); save();
    const kind = classify(q);
    busy = true; onThinking(true, kind);
    try { say("› " + q + " (queued)", "me", true); const a = await send(q, kind); onThinking(false); say(a, "raven", true); onAnswer(a); }
    catch (e) { cfg.convo.pop(); if (!e.code) cfg.queue.unshift(q); save(); busy = false; onThinking(false); if (e.code) say(`${e.message}. Dropped queued question: ${q}`, "warn", true); return; }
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
    catch (e) { return `Not linked: ${e.name === "AbortError" ? "timed out" : e.message}.`; }
  }

  // RAVEN's voice: MP3 from the Worker's /speak route (ElevenLabs). Throws if not set up or offline.
  async function tts(text, ms = 15000) {
    if (!ready() || !online()) throw new Error("offline");
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(base() + "/speak", { method: "POST", signal: ctl.signal, headers: { "Authorization": "Bearer " + cfg.token, "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
      if (!r.ok) { const j = await r.json().catch(() => ({})); const e = new Error(j.error || `HTTP ${r.status}`); e.code = j.code; if (j.code === "maintenance") onMaint(true); throw e; }
      return await r.blob();
    } finally { clearTimeout(to); }
  }

  // Quick Worker check for the start-up greeting: { ok, voice } or null within 3 s.
  async function health() {
    if (!ready() || !online()) return null;
    try { const j = await Promise.race([call("/health"), new Promise(r => setTimeout(() => r(null), 3000))]); if (j) onMaint(!!j.maintenance); return j; } catch { return null; }
  }

  function setConfig(url, token) { cfg.url = (url || "").trim(); if (token !== undefined) cfg.token = (token || "").trim(); save(); }
  function forget() { cfg.convo = []; save(); }

  onQueue(cfg.queue.length);
  addEventListener("online", flush);
  return { ask, flush, isBusy: () => busy, test, tts, health, setConfig, forget, ready, getConfig: () => ({ url: cfg.url, hasToken: !!cfg.token }), queued: () => cfg.queue.length };
}
