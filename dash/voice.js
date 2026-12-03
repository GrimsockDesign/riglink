// RAVEN voice: push-to-talk (Chrome speech recognition) and spoken replies.
// Replies use RAVEN's ElevenLabs voice through the Worker when it is set up and online,
// and fall back to the tablet's built-in voice otherwise.

// Spoken forms (Kris's rules): ° is "degrees", °F is "degrees Fahrenheit", mph is "miles per hour".
// Temperatures are always Fahrenheit, so a bare ° after a number is read as Fahrenheit too.
export function toSpeech(t) {
  return t
    .replace(/(\d)\s*°\s*F\b/g, "$1 degrees Fahrenheit")
    .replace(/(\d)\s*°(?!\s*[A-Za-z])/g, "$1 degrees Fahrenheit")
    .replace(/°\s*F\b/g, " degrees Fahrenheit")
    .replace(/°/g, " degrees")
    .replace(/\bmph\b/gi, "miles per hour")
    .replace(/(\d)\s*V\b/g, "$1 volts")
    .replace(/(\d)\s*%/g, "$1 percent")
    .replace(/\bPSI\b/gi, "P S I")
    .replace(/Tow\/Haul/gi, "Tow Haul")
    .replace(/\s{2,}/g, " ");
}

export function initVoice({ raven, prefs, savePrefs, say, chime, onListen = () => {}, onHeard = () => {} }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const audio = new Audio(); audio.preload = "auto";
  let rec = null, listening = false, gotFinal = false, url = null;

  const mode = () => prefs.voice || "tablet"; // off | tablet | raven

  function stopSpeaking() {
    audio.pause(); try { speechSynthesis.cancel(); } catch {}
  }

  function tabletVoice(text) {
    if (!("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    const vs = speechSynthesis.getVoices().filter(v => /^en(-|_)/i.test(v.lang));
    u.voice = vs.find(v => /US/i.test(v.lang) && /male|guy|david|alex/i.test(v.name)) || vs.find(v => /US/i.test(v.lang)) || vs[0] || null;
    u.rate = 1.05; u.pitch = 0.9;
    speechSynthesis.speak(u);
  }

  async function speak(text) {
    if (prefs.mute || mode() === "off" || !text) { chime("msg"); return; }
    stopSpeaking(); text = toSpeech(text);
    if (mode() === "raven") {
      try {
        const blob = await raven.tts(text);
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(blob); audio.src = url; await audio.play(); return;
      } catch (e) { if (e.message !== "offline") say(`RAVEN voice unavailable (${e.message}). Using the tablet voice.`, "warn", true); }
    }
    tabletVoice(text);
  }

  function listen() {
    if (!SR) { say("Voice input isn't available in this browser. Use Chrome on the tablet.", "warn"); return; }
    if (listening) { rec && rec.stop(); return; }
    stopSpeaking();
    rec = new SR(); rec.lang = "en-US"; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    gotFinal = false;
    rec.onstart = () => { listening = true; onListen(true); };
    rec.onresult = e => {
      let txt = ""; for (const r of e.results) txt += r[0].transcript;
      onHeard(txt, false);
      if (e.results[e.results.length - 1].isFinal) { gotFinal = true; onHeard(txt, true); raven.ask(txt); }
    };
    rec.onerror = e => {
      const m = { "not-allowed": "Microphone is blocked. Allow it for this site in Chrome.", "no-speech": "Didn't catch that. Tap and try again.", "network": "Voice input needs a signal." }[e.error];
      if (m) say(m, "warn", true);
    };
    rec.onend = () => { listening = false; onListen(false); };
    try { rec.start(); } catch { /* already started */ }
  }

  if ("speechSynthesis" in window) { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = () => speechSynthesis.getVoices(); }
  // ---- Alerts ----
  // Online with the RAVEN voice: speak the full alert (with the number) through ElevenLabs.
  // Offline, slow or failed: play a RAVEN clip saved earlier for that alert (no number), else the tablet voice.
  const CLIPS = "rl-voice";
  const clipUrl = t => new URL("voice-clip/" + encodeURIComponent(t), location.href).href;
  async function playBlob(blob) { if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob); audio.src = url; await audio.play(); }
  async function cachedClip(t) { try { const c = await caches.open(CLIPS); const r = await c.match(clipUrl(t)); return r ? await r.blob() : null; } catch { return null; } }

  async function alert(full, clip) {
    if (prefs.mute || mode() === "off") return;
    stopSpeaking();
    const spoken = toSpeech(full);
    if (mode() === "raven") {
      try { await playBlob(await raven.tts(spoken, 4000)); return; } catch {}
      const b = await cachedClip(toSpeech(clip)); if (b) { try { await playBlob(b); return; } catch {} }
    }
    tabletVoice(spoken);
  }

  // Record RAVEN clips for every alert once, so alerts keep RAVEN's voice with no signal.
  let warming = false;
  async function warmClips(phrases) {
    if (warming || mode() !== "raven" || !raven.ready() || !navigator.onLine) return;
    warming = true;
    try {
      const c = await caches.open(CLIPS); let made = 0;
      for (const p of phrases) {
        const t = toSpeech(p); if (await c.match(clipUrl(t))) continue;
        try { const b = await raven.tts(t); await c.put(clipUrl(t), new Response(b, { headers: { "Content-Type": "audio/mpeg" } })); made++; } catch { break; }
      }
      return made;
    } finally { warming = false; }
  }

  return { listen, speak, alert, warmClips, stopSpeaking, available: !!SR, isListening: () => listening };
}
