# RIG//LINK

Offline-first, OBD2-aware dash for a 2016 Ram 1500, running in Chrome on an Android tablet with an OBDLink CX (Bluetooth LE).

## Phase 0: link test (`index.html`)

A single page that proves the tablet, browser and adapter combo:

- Connects to the CX over Web Bluetooth, initializes the ELM/STN chip, reads adapter info, the protocol, supported PIDs, VIN, and stored and pending codes.
- Polls the standard Mode 01 PIDs the truck supports and shows live tiles.
- Tracks GPS, counts miles from OBD speed and from GPS, and keeps the screen awake.
- Records about one sample per second, saves to IndexedDB so a reload doesn't lose the drive, and exports a JSON file.
- Terminal for read-only probing (AT, Mode 01/03/09/22). Commands that clear codes or write to modules are blocked.
- PROBE TCM sweeps the transmission module (Mode 22, IDs 1000–2FFF) and lists the IDs that answer. WATCH TCM reads the 58 IDs it found every few seconds during a drive and saves them in the log.
- DEMO MODE runs a simulated adapter so the page can be tried without the truck.

Web Bluetooth needs an https page (or localhost), Chrome on Android, and Bluetooth plus Location turned on.

## Dash app (`dash/`)

The in-truck UI, built screen by screen on a demo drive simulator so it can be tried without the truck. Open `/dash/` on the Pages site (https://grimsockdesign.github.io/riglink/dash/). It installs as an app: in Chrome on the tablet, open the menu (⋮) and choose **Install app** (or **Add to home screen → Install**). It then launches full screen and works offline. The layout is a fixed 1280×720 canvas scaled to the window, sized for a landscape 8" tablet. Tap the RIG//LINK logo for demo controls (speed, jump to CLIMB / HOT / LOW TIRE, toggle network).

| Screen | What it does |
| --- | --- |
| DASH | 7-segment speed, RPM ladder, gear, gauges with sparklines (trans, coolant, volts, fuel, intake, oil), tire pressures, local alert rules with hysteresis and rate-of-rise, audio chimes, wake lock. |
| DIAG | Stored, pending and permanent codes with notes and freeze frames, readiness monitors, misfire counters per cylinder, PID explorer, baseline list for known codes. Clearing codes only works when parked and confirmed. |
| MAINT | Severe-duty service schedule with due/overdue status, open issues, planned work, service history and mods. LOG SERVICE form, odometer edit, IMPORT BASELINE / EXPORT. |
| PRE-TRIP | Trip setup (days, miles, terrain, camper, towing, remote) builds a checklist from live readings, codes and MAINT status. Checking an inspection item logs it to MAINT. Verdict ring: GO / GO WITH FLAGS. |
| LOG | Current trip card, Work/Personal tagging with business purpose, trip list filters, year summary with editable mileage rate, IRS-style CSV export. Saved trips advance the MAINT odometer. |
| SYS | Skin (green / amber / ice), night mode, scanlines, audio, data source, build and demo drive controls. |

**RAVEN** (Real-time Advisory Vehicle Engine Network) is the AI co-pilot in the footer. Answers come from Claude through the RAVEN Worker (`worker/`), set up in SYS > RAVEN LINK. Local alerts never depend on it.

- **Talk:** tap TALK and speak, or tap the footer to open the log and type. Questions asked with no signal are queued and sent when it returns.
- **Voice:** SYS > RAVEN VOICE picks OFF, TABLET (built-in voice) or RAVEN (the ElevenLabs RAVEN voice through the Worker). Degrees, °F, mph, volts and PSI are spoken in full.
- **Alerts:** RAVEN reads each alert after the chime. It saves one RAVEN clip per alert so alerts keep its voice with no signal; the tablet voice is the last fallback.
- **Greeting:** the first tap anywhere wakes RAVEN ("Good morning/afternoon/evening Commander. All systems online and standing by."). It runs a real check first and names up to three problems instead: alerts, no signal, RAVEN link or voice down, trouble codes, overdue service.

### Files

- `theme.css`: global tokens (colors, fonts, glow, sizes) and skins. Restyle the whole app from here.
- `dash.css`: layout and per-screen styles.
- `app.js`: main loop, DASH, alerts, audio, RAVEN footer, view switching.
- `sim.js`: demo drive simulator.
- `diag.js`, `maint.js`, `pretrip.js`, `log.js`: one module per screen.
- `raven.js`: RAVEN chat client and offline queue.
- `voice.js`: push-to-talk, spoken answers, spoken alerts and saved alert clips.
- `sw.js`, `manifest.webmanifest`, `icons/`: installable app and offline support. Bump `VERSION` in `sw.js` and the build label in `index.html` each release.
- `../worker/`: the Cloudflare Worker that holds the Anthropic key. Deploy steps in `worker/README.md`.

Plain ES modules, no build step.

### Data and privacy

Everything is stored on the device in `localStorage` (`rl-maint-v1`, `rl-pretrip-v1`, `rl-log-v1`, `rl-raven-v1`, `rl-prefs`); RAVEN alert clips are in the `rl-voice` cache. The repo is public, so the truck's real service history is not in it: MAINT shows sample data until a baseline JSON file is imported on the tablet with IMPORT BASELINE. Use EXPORT to back it up.

API keys (Anthropic, ElevenLabs, Resend) never go in this repo or the page. They live as secrets in the Cloudflare Worker. The tablet stores only the Worker URL and a device token. The Worker enforces its own limits, a daily budget and an emergency stop; see `worker/README.md`. RAVEN questions send a text snapshot of the truck to Anthropic.

## Status and next steps (Dec 3)

Done: all six dash screens (on the demo simulator), installable app, Phase 0 link test on the truck, RAVEN chat and voice (v0.9.2).

Next up:

1. **Find trans temp.** The Dec 5 WATCH drive ruled out the 58 single-frame TCM IDs. Next: on the Phase 0 page, first tap **SNIFF CAN** (30 s; if it hears broadcast messages, the cluster's own trans temp, oil temp and oil pressure are probably among them), then the 2-minute **PROBE TCM + PCM service 21**, then **PROBE PCM 1000–2FFF** and run it parked with the engine on (about 30 minutes). Then a WATCH drive from cold, noting the cluster's trans temp, oil temp and oil pressure 3–4 times with the time. The PCM probe should also turn up oil temp and oil pressure. If trans temp isn't there, try **PROBE TCM 0000–0FFF + 3000–3FFF**.
2. **Phase 1:** swap the simulator for the live CX in `dash/`, with trans temp from step 1.
   - **Seamless connect:** filter the Bluetooth picker to OBDLink adapters only (no scrolling); a RIG//LINK logo boot screen while disconnected, where one tap connects and unlocks RAVEN's voice; auto-reconnect when the CX powers up while the app stays open (tablet kept on in the truck), with a "Welcome back, Commander" greeting; reconnect to the remembered adapter after a restart where Chrome supports it (check on the Lenovo), else one tap on the logo.

## Roadmap

- **Phase 0 (mostly done):** CX link confirmed on the truck (CAN 11/500, PCM and TCM both answer, no codes). Still open: trans temp ID (above), TPMS, and the codes the ASC and shutter delete leave behind for the DIAG baseline. Oil temp isn't a standard PID on this PCM; look for it later with Mode 22.
- **Phase 1:** live adapter in `dash/`.
- **Phase 2:** RAVEN chat and voice are done. Still to do: AI pre-trip notes, emailed mileage logs via Resend.
- **Later:** real odometer from the instrument cluster (the engine computer doesn't report it), engine hours, oil temp and oil pressure, a Bluetooth steering-wheel talk button, and a wake word.

See `CHANGELOG.md` for what changed when.
