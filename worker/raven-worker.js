// RIG//LINK · RAVEN proxy (Cloudflare Worker)
//
// The tablet talks to this Worker; only the Worker talks to Anthropic.
// The Anthropic key never leaves Cloudflare and never appears in this repo.
//
// Secrets (Workers > raven > Settings > Variables and Secrets, type "Secret"):
//   ANTHROPIC_API_KEY  your Anthropic key
//   DEVICE_TOKEN       a long random string; the same value goes in the app's SYS > RAVEN LINK
// Optional plain variables:
//   ALLOWED_ORIGINS    comma-separated, default https://grimsockdesign.github.io
//   MODEL              default claude-opus-5-5
// Optional, for RAVEN's spoken voice (POST /speak):
//   ELEVENLABS_API_KEY  secret; an ElevenLabs key limited to text-to-speech is enough
//   ELEVENLABS_VOICE_ID plain variable; the RAVEN voice's ID from ElevenLabs
//   ELEVENLABS_MODEL    default eleven_flash_v2_5 (fast, low latency)
//
// Written as a single file with plain fetch (no npm SDK) so it can be pasted
// straight into the Cloudflare dashboard editor with no build step.

const DEFAULT_ORIGINS = "https://grimsockdesign.github.io";
const DEFAULT_MODEL = "claude-opus-5-5";
const MAX_TURNS = 24;
const MAX_CHARS = 4000;
const MAX_CONTEXT = 12000;

const SYSTEM = `You are RAVEN (Real-time Advisory Vehicle Engine Network), the voice of RIG//LINK, a dash-mounted tablet in Kris's work truck (a heavily modified 2016 Ram 1500 4x4, 5.7 Hemi, 8-speed, 37" tires, 3.21 gears).

Kris often reads you at a glance while driving. Lead with the answer in one or two short, plain sentences. Add detail only when asked, or when safety needs it. No markdown, no lists unless asked: your reply shows on a one-line ticker and a small log.

The app already runs its own alerts locally (trans temp, coolant, voltage, fuel, tires). Support those alerts; don't contradict a danger alert. If something sounds unsafe to keep driving on, say so first.

Use the live truck snapshot below for numbers, codes, and service status. If the snapshot says DEMO, the data is simulated, so say so if Kris treats it as real. If you don't know or the data isn't there, say that rather than guess. Don't suggest clearing codes while moving.

Your replies are also read aloud. All temperatures are Fahrenheit: write them as a number with °F (for example 182°F), never Celsius. Write speeds in mph.`;

export default {
  async fetch(req, env) {
    const origins = (env.ALLOWED_ORIGINS || DEFAULT_ORIGINS).split(",").map(s => s.trim());
    const origin = req.headers.get("Origin") || "";
    const cors = {
      "Access-Control-Allow-Origin": origins.includes(origin) ? origin : origins[0],
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin",
    };
    const json = (body, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (origin && !origins.includes(origin)) return json({ error: "origin not allowed" }, 403);

    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!env.DEVICE_TOKEN || !(await sameSecret(token, env.DEVICE_TOKEN))) return json({ error: "bad device token" }, 401);
    if (!env.ANTHROPIC_API_KEY) return json({ error: "ANTHROPIC_API_KEY secret is not set on the Worker" }, 500);

    const path = new URL(req.url).pathname;
    if (req.method === "GET" && path === "/health") return json({ ok: true, model: env.MODEL || DEFAULT_MODEL, voice: !!(env.ELEVENLABS_API_KEY && env.ELEVENLABS_VOICE_ID) });
    if (req.method === "POST" && path === "/speak") return speak(req, env, cors, json);
    if (req.method !== "POST" || path !== "/chat") return json({ error: "not found" }, 404);

    let body;
    try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); }
    const msgs = Array.isArray(body.messages) ? body.messages.slice(-MAX_TURNS) : [];
    while (msgs.length && msgs[0].role !== "user") msgs.shift();
    const clean = [];
    for (const m of msgs) {
      if ((m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string" || !m.content.trim()) continue;
      const content = m.content.slice(0, MAX_CHARS);
      if (clean.length && clean[clean.length - 1].role === m.role) clean[clean.length - 1].content += "\n" + content;
      else clean.push({ role: m.role, content });
    }
    if (!clean.length || clean[clean.length - 1].role !== "user") return json({ error: "last message must be from the user" }, 400);
    const context = typeof body.context === "string" ? body.context.slice(0, MAX_CONTEXT) : "";

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": env.ANTHROPIC_API_KEY,
        "anthropic-version": "2026-10-21",
        "anthropic-beta": "server-side-fallback-2026-07-01",
      },
      body: JSON.stringify({
        model: env.MODEL || DEFAULT_MODEL,
        max_tokens: 4000,
        output_config: { effort: "low" },
        fallbacks: "default",
        system: SYSTEM + (context ? "\n\n<truck_snapshot>\n" + context + "\n</truck_snapshot>" : ""),
        messages: clean,
      }),
    });

    let data;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok || !data) {
      const msg = data?.error?.message || `Anthropic returned ${res.status}`;
      return json({ error: msg, status: res.status }, res.status === 429 ? 429 : 502);
    }
    if (data.stop_reason === "refusal") {
      return json({ text: "I can't help with that one.", stop_reason: "refusal", usage: data.usage });
    }
    const text = (data.content || []).filter(b => b.type === "text").map(b => b.text).join("").trim();
    return json({ text: text || "(no answer)", stop_reason: data.stop_reason, model: data.model, usage: data.usage });
  },
};

// Constant-time comparison via SHA-256 digests.
async function sameSecret(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < u.length; i++) diff |= u[i] ^ v[i];
  return diff === 0;
}

// Text to speech with the RAVEN voice on ElevenLabs. Returns MP3 audio.
async function speak(req, env, cors, json) {
  if (!env.ELEVENLABS_API_KEY || !env.ELEVENLABS_VOICE_ID) return json({ error: "voice not set up on the Worker" }, 501);
  let body; try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); }
  const text = typeof body.text === "string" ? body.text.trim().slice(0, 800) : "";
  if (!text) return json({ error: "no text" }, 400);
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(env.ELEVENLABS_VOICE_ID)}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": env.ELEVENLABS_API_KEY, "content-type": "application/json", "accept": "audio/mpeg" },
    body: JSON.stringify({ text, model_id: env.ELEVENLABS_MODEL || "eleven_flash_v2_5" }),
  });
  if (!res.ok) {
    let msg = `ElevenLabs returned ${res.status}`;
    try { const j = await res.json(); msg = j?.detail?.message || j?.detail || msg; } catch {}
    return json({ error: typeof msg === "string" ? msg : JSON.stringify(msg) }, 502);
  }
  return new Response(res.body, { headers: { ...cors, "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
}
