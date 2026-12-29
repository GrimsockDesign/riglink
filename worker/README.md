# RAVEN Worker

A small Cloudflare Worker that sits between the tablet and the AI and voice providers. It holds the Anthropic and ElevenLabs keys as secrets, only answers requests that carry your device token, and enforces its own limits and spending budget before any paid call.

The keys are never in this repo, never in the page, and never on the tablet. The tablet stores only the Worker URL and the device token.

## What protects it

- **Device token** on every route. Wrong or missing token: rejected before anything else, nothing is spent. (The origin check and CORS only turn away other websites; they are not security.)
- **Limits in KV** (`RAVEN_KV`), checked before each paid call: 6 questions a minute, 150 a day, 400k tokens a day, about $3 a day, 40,000 spoken characters a day, short burst limits for voice. Edit `LIMITS` at the top of `raven-worker.js`.
- **Circuit breaker:** a burst far above normal use (40 questions or 80 voice clips in 10 minutes) stops all paid calls for 6 hours.
- **Emergency stop:** set a plain variable `RAVEN_DISABLED` to any text (the reason) and deploy. Every paid call is refused; `/health` still answers and the app hides TALK.
- **Fixed server settings:** model from an allowlist, 1,500 output tokens, bounded message count and length, 30 s timeout, no retries.
- **Strict input checks:** JSON only, size cap, unknown fields rejected.
- **Generic errors:** provider error text stays in the Worker log, never in the response.
- **Usage log:** one line per call in Workers Logs (tokens, estimated cost, outcome, request ID), never the question text. `GET /usage` returns today's and yesterday's totals.
- **Fail closed:** without the KV binding, paid calls are refused.

The provider-side spend limit (Anthropic Console) is the hard backstop: KV counters are close to exact for one tablet but are not atomic.

## Deploy or update (Cloudflare dashboard)

1. **Device token.** On your Mac: `openssl rand -hex 24`. Keep it somewhere private (Notes). Don't put it in chat or the repo.
2. **Worker.** Workers & Pages → `raven` (or Create → Create Worker, name `raven`).
3. **KV namespace.** Storage & Databases → KV → Create namespace, name `raven-usage`. Then the Worker → Settings → Bindings → Add → KV namespace: variable name `RAVEN_KV`, namespace `raven-usage`.
4. **Secrets.** Worker → Settings → Variables and Secrets → Add, type **Secret** for each:
   - `ANTHROPIC_API_KEY`: a key from a dedicated Anthropic workspace with a monthly spend limit.
   - `DEVICE_TOKEN`: the token from step 1.
   - `ELEVENLABS_API_KEY`: an ElevenLabs key limited to text-to-speech, with a credit limit.
   - `ELEVENLABS_VOICE_ID`: the RAVEN voice ID.
5. **Logs.** Worker → Settings → Observability → enable Workers Logs.
6. **Code.** Edit code → replace everything with `raven-worker.js` from this folder → Deploy.
7. **Tablet and desktop.** SYS → RAVEN LINK: paste the Worker URL and the new device token → SAVE + TEST. It should say "Linked" with today's count.

The Worker doesn't update when the repo does. After any change to `raven-worker.js`, repeat step 6. The last change to it was with dash v1.2.1 (Dec 19); v1.2.2 and v1.3 need no redeploy. To go back to the v1.3 version, paste [`raven-worker.js` from commit `f9945db`](https://github.com/GrimsockDesign/riglink/blob/f9945dbdd31589bd798780498d128eb2a2623325/worker/raven-worker.js).

## Emergency stop

Worker → Settings → Variables and Secrets → Add, type **Text**, name `RAVEN_DISABLED`, value the reason (for example `keys rotated Dec 4`) → Deploy. To reopen, delete the variable and deploy. To clear a tripped breaker early, delete the `breaker` key in the `raven-usage` KV namespace.

## Rotating

- **Device token:** make a new one, replace `DEVICE_TOKEN`, paste it into SYS → RAVEN LINK on each device. The old one stops working right away.
- **Provider keys:** create the new key, replace the secret, deploy, test, then revoke the old key at the provider.

## What it sends

Each question goes to Anthropic with the last few turns of the conversation and a text snapshot of the truck: live readings, trip, codes, maintenance due, open issues, and the truck's baseline and service history imported in MAINT. Spoken replies go to ElevenLabs as text. The Worker stores only daily counters, not questions or answers.
