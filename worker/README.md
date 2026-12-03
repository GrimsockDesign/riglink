# RAVEN Worker

A small Cloudflare Worker that sits between the tablet and the Anthropic API. It holds the Anthropic key as a secret, only answers requests that carry your device token from the RIG//LINK page, and passes the question plus a live truck snapshot to Claude.

The key is never in this repo, never in the page, and never on the tablet.

## Deploy (Cloudflare dashboard, about 10 minutes)

1. **Make a device token.** On your Mac, open Terminal and run `openssl rand -hex 24`. Copy the result somewhere private (Notes, or email it to yourself) so you can paste it on the tablet later. Don't put it in chat or in the repo.
2. **Create the Worker.** dash.cloudflare.com → Workers & Pages → Create → Create Worker. Name it `raven` → Deploy.
3. **Paste the code.** Click Edit code, select everything in the editor, replace it with the contents of `raven-worker.js` from this folder, then Deploy.
4. **Add the secrets.** Back on the Worker → Settings → Variables and Secrets → Add:
   - Type **Secret**, name `ANTHROPIC_API_KEY`, value: your key from console.anthropic.com.
   - Type **Secret**, name `DEVICE_TOKEN`, value: the token from step 1.
   Deploy again if it asks.
5. **Note the URL.** It looks like `https://raven.<your-subdomain>.workers.dev`.
6. **Link the tablet.** Open the dash → SYS → RAVEN LINK. Paste the Worker URL and the device token, tap SAVE + TEST. It should say "Linked."

Set a monthly spend limit in the Anthropic Console (Settings → Limits) as a backstop.

## RAVEN's voice (ElevenLabs, optional)

1. In ElevenLabs, create an API key. If it lets you limit permissions, allow text-to-speech only, and set a credit limit.
2. Open your RAVEN voice in ElevenLabs and copy its **voice ID**.
3. On the Worker → Settings → Variables and Secrets → Add:
   - Type **Secret**, name `ELEVENLABS_API_KEY`, value: the key.
   - Type **Text** (plain), name `ELEVENLABS_VOICE_ID`, value: the voice ID.
4. Paste the latest `raven-worker.js` into the Worker editor and Deploy (the voice route is new).
5. On the tablet: SYS → RAVEN LINK → SAVE + TEST should now say "RAVEN voice ready". Then SYS → RAVEN VOICE → **RAVEN**.

Optional: `ELEVENLABS_MODEL` (default `eleven_flash_v2_5`, the low-latency model).

## Options

Plain (non-secret) variables, if you need them:

- `ALLOWED_ORIGINS`: comma-separated sites allowed to call the Worker. Default `https://grimsockdesign.github.io`.
- `MODEL`: defaults to `claude-opus-5-5`.

## What it sends

Each question goes to Anthropic with the last few turns of the conversation and a text snapshot of the truck: live readings, trip, codes, maintenance due and open issues. Nothing is stored on the Worker.

## Rotating the token

Make a new token, replace `DEVICE_TOKEN` on the Worker, and paste the new one into SYS → RAVEN LINK. The old token stops working right away.
