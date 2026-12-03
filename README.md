# RIG//LINK

Offline-first, OBD2-aware dash for a 2016 Ram 1500, running in Chrome on an Android tablet with an OBDLink CX (Bluetooth LE).

## Phase 0: link test (`index.html`)

A single page that proves the tablet, browser and adapter combo:

- Connects to the CX over Web Bluetooth, initializes the ELM/STN chip, reads adapter info, the protocol, supported PIDs, VIN, and stored and pending codes.
- Polls the standard Mode 01 PIDs the truck supports and shows live tiles.
- Tracks GPS, counts miles from OBD speed and from GPS, and keeps the screen awake.
- Records about one sample per second, saves to IndexedDB so a reload doesn't lose the drive, and exports a JSON file.
- Terminal for read-only probing (AT, Mode 01/03/09/22). Commands that clear codes or write to modules are blocked.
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

**RAVEN** (Real-time Advisory Vehicle Engine Network) is the AI co-pilot in the footer. Tap TALK and speak, or tap the footer to open the log and type. RAVEN answers out loud in the tablet voice or your ElevenLabs RAVEN voice (SYS > RAVEN VOICE). Answers come from Claude through the RAVEN Worker (`worker/`), set up in SYS > RAVEN LINK. Local alerts never depend on it.

### Files

- `theme.css`: global tokens (colors, fonts, glow, sizes) and skins. Restyle the whole app from here.
- `dash.css`: layout and per-screen styles.
- `app.js`: main loop, DASH, alerts, audio, RAVEN footer, view switching.
- `sim.js`: demo drive simulator.
- `diag.js`, `maint.js`, `pretrip.js`, `log.js`: one module per screen.
- `raven.js`: RAVEN chat client and offline queue.
- `../worker/`: the Cloudflare Worker that holds the Anthropic key. Deploy steps in `worker/README.md`.

Plain ES modules, no build step.

### Data and privacy

Everything is stored on the device in `localStorage` (`rl-maint-v1`, `rl-pretrip-v1`, `rl-log-v1`, `rl-raven-v1`). The repo is public, so the truck's real service history is not in it: MAINT shows sample data until a baseline JSON file is imported on the tablet with IMPORT BASELINE. Use EXPORT to back it up.

API keys (Anthropic, Resend) never go in this repo or the page. They live as secrets in the Cloudflare Worker. The tablet stores only the Worker URL and a device token. RAVEN questions send a text snapshot of the truck to Anthropic.

## Roadmap

- **Phase 0 (next):** drive test with the OBDLink CX. Confirm the link, find transmission temp (Mode 22 from the TCM) and TPMS, and record which codes the ASC delete and shutter delete leave behind for the DIAG baseline.
- **Phase 1:** swap the simulator for the live adapter in `dash/`.
- **Phase 2 (in progress):** RAVEN on the Anthropic API via the Worker (done in v0.6), AI pre-trip notes, emailed mileage logs via Resend.

- **Later:** read the real odometer from the instrument cluster (the engine computer doesn't report it), and track engine hours.

See `CHANGELOG.md` for what changed when.
