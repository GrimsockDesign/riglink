# RIG//LINK

Offline-first, OBD2-aware dash for a 2016 Ram 1500, running in Chrome on an Android tablet with an OBDLink CX (Bluetooth LE).

**Current version: dash v1.3 (Dec 29, 2026).** It reads the truck live, and it is the saved rollback point (commit `f9945db`). See [Known issues](#known-issues-in-v13) and [Rolling back](#rolling-back).

## Phase 0: link test (`index.html`)

A single page that proves the tablet, browser and adapter combo:

- Connects to the CX over Web Bluetooth, initializes the ELM/STN chip, reads adapter info, the protocol, supported PIDs, VIN, and stored and pending codes.
- Polls the standard Mode 01 PIDs the truck supports and shows live tiles.
- Tracks GPS, counts miles from OBD speed and from GPS, and keeps the screen awake.
- Records about one sample per second, saves to IndexedDB so a reload doesn't lose the drive, and exports a JSON file.
- Terminal for read-only probing (AT, Mode 01/03/09/22). Commands that clear codes or write to modules are blocked.
- PROBE TCM sweeps the transmission module (Mode 22, IDs 1000–2FFF) and lists the IDs that answer. WATCH TCM reads the 58 IDs it found every few seconds during a drive and saves them in the log.
- PROBE also has a picker for engine computer (PCM) ID ranges. SNIFF CAN lists the messages the truck's modules broadcast, and CAN DECODE shows the known ones live.
- OBDb SIGNALS reads candidate signals from the [OBDb Ram-1500 dataset](https://github.com/OBDb/Ram-1500) (CC BY-SA 4.0). MARK saves what the cluster shows next to the raw values, which is how the readings below were matched.
- DEMO MODE runs a simulated adapter so the page can be tried without the truck.

Web Bluetooth needs an https page (or localhost), Chrome on Android, and Bluetooth plus Location turned on.

## Dash app (`dash/`)

The in-truck UI. It reads the truck through the OBDLink CX, and a demo drive simulator lets you try it without the truck. Open `/dash/` on the Pages site (https://grimsockdesign.github.io/riglink/dash/). It installs as an app: in Chrome on the tablet, open the menu (⋮) and choose **Install app** (or **Add to home screen → Install**). It then launches full screen and works offline. The layout is 1280 wide and 720 to 820 tall, scaled to fill a landscape 8" tablet (Galaxy Tab Active3) without scrolling. Tap the RIG//LINK logo for demo controls (speed, jump to START / CLIMB / HOT, toggle network).

**Connecting:** on the boot screen, TAP TO CONNECT links the CX and wakes RAVEN. If Chrome remembers the adapter, it links on launch. While the app stays open it reconnects on its own after a drop. DEMO DRIVE is on the boot screen and in SYS > DATA SOURCE.

| Screen | What it does |
| --- | --- |
| DASH | RPM, gear, engine load and trans temp on top; oil pressure, oil temp, coolant, battery and fuel below; speed and odometer small in the corner (tap ODO to correct it). Local alert rules with hysteresis and rate-of-rise, audio chimes, wake lock. |
| DIAG | Live: stored and pending codes with notes, readiness monitors, PID explorer, baseline list for known codes. Permanent codes, freeze frames, misfire counters and clearing codes work only in the demo for now. |
| MAINT | Severe-duty service schedule with due/overdue status, open issues, planned work, service history and mods. LOG SERVICE form, odometer edit, IMPORT BASELINE / EXPORT. |
| PRE-TRIP | Trip setup (days, miles, terrain, camper, towing, remote) builds a checklist from live readings, codes and MAINT status. Checking an inspection item logs it to MAINT. Verdict ring: GO / GO WITH FLAGS. |
| LOG | Current trip card, Work/Personal tagging with business purpose, trip list filters, year summary with editable mileage rate, IRS-style CSV export. Saved trips add their miles to the MAINT odometer only when the truck isn't supplying it. |
| SYS | Skin (green / amber / ice), night mode, scanlines, audio, data source, RAVEN link and voice, and BUILD: version, screen size and the LINK LOG of CX drops. |

### Where each reading comes from

All read-only. Bytes are counted from 0.

| Reading | Source | Checked against the cluster |
| --- | --- | --- |
| Trans temp | Transmission module, Mode 22 `04FE`, °C = byte − 40 | Within 2 °F, from 42 to 179 °F |
| Gear | Transmission module, Mode 22 `5503` (P, R, N, 1–8) | Followed every shift |
| Odometer | CAN `310` bytes 4–6, 0.1 km steps | To the mile |
| Oil temp | CAN `2A0` byte 3, °C = byte − 40 | Yes (the cluster shows only "<122" when cold) |
| Oil pressure | CAN `2A0` byte 2 × 4 kPa | Yes |
| Coolant | PID `05`; CAN `180` byte 1 as fallback | Yes |
| Speed, RPM, load, battery, fuel, intake air | Standard PIDs `0D`, `0C`, `04`, `42`, `2F`, `0F` | Speed matches GPS |

Not available through the CX on this truck: tire pressures and total engine hours. Any reading older than 10 seconds shows as "--".

**RAVEN** (Real-time Advisory Vehicle Engine Network) is the AI co-pilot in the footer. Answers come from Claude through the RAVEN Worker (`worker/`), set up in SYS > RAVEN LINK. Local alerts never depend on it.

- **Talk:** tap TALK and speak, or tap the footer to open the log and type. Questions asked with no signal are queued and sent when it returns. After she answers, the mic stays open 7 seconds for a follow-up (SYS > RAVEN VOICE > FOLLOW-UP).
- **What she knows:** each question carries the live readings, codes, maintenance and the baseline imported in MAINT. She can't browse the web yet.
- **Voice:** SYS > RAVEN VOICE picks OFF, TABLET (built-in voice) or RAVEN (the ElevenLabs RAVEN voice through the Worker). Units are spoken in full, and temperatures are just "degrees" (always Fahrenheit).
- **Alerts:** RAVEN reads each alert after the chime. It saves one RAVEN clip per alert so alerts keep its voice with no signal; the tablet voice is the last fallback.
- **Greeting:** the first tap anywhere wakes RAVEN ("Good morning/afternoon/evening Commander. All systems online and standing by."). It runs a real check first and names up to three problems instead: alerts, no signal, RAVEN link or voice down, trouble codes, overdue service.

### Files

- `theme.css`: global tokens (colors, fonts, glow, sizes) and skins. Restyle the whole app from here.
- `dash.css`: layout and per-screen styles.
- `app.js`: main loop, DASH, alerts, audio, RAVEN footer, view switching.
- `obd.js`: the live CX link: Bluetooth, standard PIDs, transmission module reads, CAN decodes, watchdog and reconnect.
- `sim.js`: demo drive simulator.
- `truck.js`: notes on how the dash reads this truck, sent to RAVEN.
- `intent.js`: sorts what you say into truck question, outside question or conversation.
- `diag.js`, `maint.js`, `pretrip.js`, `log.js`: one module per screen.
- `raven.js`: RAVEN chat client and offline queue.
- `voice.js`: push-to-talk, spoken answers, spoken alerts and saved alert clips.
- `sw.js`, `manifest.webmanifest`, `icons/`: installable app and offline support. Bump `VERSION` in `sw.js` and the build label in `index.html` each release.
- `../worker/`: the Cloudflare Worker that holds the Anthropic key. Deploy steps in `worker/README.md`.

Plain ES modules, no build step.

### Data and privacy

Everything is stored on the device in `localStorage` (`rl-maint-v1`, `rl-pretrip-v1`, `rl-log-v1`, `rl-raven-v1`, `rl-linklog-v1`, `rl-prefs`); RAVEN alert clips are in the `rl-voice` cache. The repo is public, so the truck's real service history is not in it: MAINT shows sample data until a baseline JSON file is imported on the tablet with IMPORT BASELINE. Use EXPORT to back it up.

API keys (Anthropic, ElevenLabs, Resend) never go in this repo or the page. They live as secrets in the Cloudflare Worker. The tablet stores only the Worker URL and a device token. The Worker enforces its own limits, a daily budget and an emergency stop; see `worker/README.md`. RAVEN questions send a text snapshot of the truck to Anthropic.

## Known issues in v1.3

Reported from the truck on Dec 29. Causes not confirmed yet.

1. **RAVEN acts as if she's on demo data and offline.** On load she says she can't reach her server, then reads out the demo readings, even with the tablet online. Questions are only queued, not answered.
2. **The CX link drops after about 5–7 minutes**, also with nobody talking to RAVEN. The gauges go blank and RAVEN gives no alert. SYS > BUILD > LINK LOG records each drop it detects. *v1.3.1 adds the fixes below (see CHANGELOG). Waiting for a drive to confirm.* The dash now resets the CX when a settings switch-back is lost or the truck stops answering, reconnects Bluetooth if the engine is running but no data comes, and RAVEN says out loud when the link is down for more than 6 s.

## Rolling back

Commit [`f9945db`](https://github.com/GrimsockDesign/riglink/tree/f9945dbdd31589bd798780498d128eb2a2623325) is the known-good point for v1.3: all readings confirmed on the truck. To put it back on the live site without losing the later history or changelog:

```sh
git fetch origin main
git checkout -b rollback-v1.3 origin/main
git rm -rq dash index.html worker/raven-worker.js
git checkout f9945db -- dash index.html worker/raven-worker.js
git commit -m "Roll back to v1.3"
git push -u origin rollback-v1.3
```

Open a pull request and merge it. GitHub Pages republishes in a minute or two; then close and reopen the app on the tablet, online, and check that SYS > BUILD says `dash v1.3`.

- Data on the tablet (baseline, trips, settings) is not part of the rollback and stays where it is. EXPORT in MAINT first if a newer version changed how it's stored.
- The Cloudflare Worker doesn't follow the repo. If it was changed after v1.3, paste [`raven-worker.js` from `f9945db`](https://github.com/GrimsockDesign/riglink/blob/f9945dbdd31589bd798780498d128eb2a2623325/worker/raven-worker.js) and deploy (see `worker/README.md`).

## Status and next steps (Dec 29)

Done: Phase 0 link test, all six screens, live CX readings confirmed on the truck, installable app, RAVEN chat and voice.

Next up:

1. Fix the two known issues above.
2. GPS trip miles, clearing codes (parked, with confirm), misfire counters and freeze frames from the truck.
3. Baseline the codes the ASC and shutter delete leave behind, so DIAG treats them as expected.

## Roadmap

- **Phase 0 (done):** CX link, and the source of each reading. Tire pressures turned out to be out of the CX's reach.
- **Phase 1 (readings done):** live CX in `dash/`. The known issues and next steps above are what's left.
- **Phase 2:** RAVEN chat and voice are built. Still to do: AI pre-trip notes, emailed mileage logs via Resend.
- **Later:** RAVEN web search and memory, a Bluetooth steering-wheel talk button, and a wake word.

See `CHANGELOG.md` for what changed when.
