# Changelog

All dates 2026. Versions match the build label on the SYS screen.

## dash v1.3.1: CX link drops (Dec 29)
Fix for "the CX link drops after about 5–7 minutes, gauges go blank, no RAVEN alert". The exact trigger isn't confirmed yet (the LINK LOG will show it); these changes cover the ways the link could go blank and stay blank.
- **Adapter settings that didn't switch back.** Every CAN listen (every 2.5 s) and TCM read switches the CX's settings and switches them back. If one switch-back reply was lost, every later request failed while the link looked fine, and nothing reset it. Switch-backs now have to answer OK. If one doesn't, the dash resets the adapter (ATZ and its settings) before the next request.
- **Replies out of step.** After a command timed out, its late reply could be taken as the answer to the next command. The dash now waits for stragglers after a timeout.
- **A bare return no longer repeats a command.** After a CAN listen, the stop key is sent only if the listen is still running.
- **Truck stops answering with the link up.** The dash resets the adapter once. If there's still nothing, it reads battery voltage from the CX: charging voltage (13.2 V or more) means the engine is running, so it reconnects Bluetooth from scratch, up to 3 times in 3 minutes. A low voltage means the engine is off, as before.
- **Failed reconnect tries are closed** before the next one, so a stuck try can't overlap it.
- **RAVEN speaks up.** If the link isn't back within 6 s, she chimes and says "Commander, I've lost the truck link. Gauges are blank. Reconnecting now." "Link restored" is spoken only after that.
- **LINK LOG** also records adapter resets, "no data" (engine off?) with the battery voltage, the engine coming back, and the last adapter message before each drop or reset.

## Rollback point: v1.3 (Dec 29)
- Commit [`f9945db`](https://github.com/GrimsockDesign/riglink/tree/f9945dbdd31589bd798780498d128eb2a2623325) (PR #8) is the first build where Kris confirmed on the truck that all the parameter readings work. Steps to go back to it are in the README under "Rolling back".
- Known issues in v1.3, reported from the same drive. Causes not confirmed yet:
  - **RAVEN acts as if she's on demo data and offline.** On load she says she can't reach her server, then reads out the demo readings, even with the tablet online. Questions aren't answered; they are only queued.
  - **The CX link drops after about 5–7 minutes**, also with nobody talking to RAVEN. The gauges go blank and RAVEN gives no alert.
- README and the Worker README brought up to date with v1.3. No app code changed.

## dash v1.3: real trans temp, real gear, real odometer (Dec 29)
From the Dec 28 OBDb probe drive (5 cluster marks, cold to warm):
- TRANS TEMP now comes from the transmission module itself (TCM Mode 22 04FE, °C = byte − 40). Against the cluster: 42/42, 136/134, 163/163, 180/179 °F. The "estimate" flag is gone.
- The old trans number (CAN 310 byte 6) was never a temperature: it is the low byte of the odometer, which is why it read 205 against the cluster's 102 and drifted. It is no longer used for trans.
- GEAR comes from the TCM (Mode 22 5503): P, R, N, 1–8, marked TCM instead of CALC. It followed every shift on the drive. The rpm/speed calculation stays as a fallback.
- ODO is read from the truck: CAN 310 bytes 4–6, 0.1 km steps. Against the cluster: 113,893.6 vs 113,893.7 and 113,903.6 vs 113,903. MAINT's odometer follows it, and a finished trip no longer adds its miles on top.
- RAVEN's truck notes and DIAG's live data list say where each reading comes from.
- Phase 0 page: the CAN 310 tile now shows the odometer.
- Also confirmed on the drive but not switched (CAN already matches): oil pressure PCM 22 022A (psi = byte × 0.58) and oil temp PCM 21 2D. Not available on this truck: total engine run time (PID 7F), PID A6 odometer, PCM gear and trans IDs (A0xx, B0xx), TPMS (742).

## dash v1.2.2: link drops, ODO, trans temp note (Dec 19)
- OBD link no longer gets stuck. Every Bluetooth step now has a time limit (connect 12 s, adapter start-up 20 s, each write 2.5 s), so a hung step can't freeze the gauges or the reconnect loop.
- New watchdog: if the CX stops answering for 10 s without Bluetooth reporting a drop, the dash drops the link itself and reconnects (it used to sit there with "--" forever).
- Reconnects no longer risk adding a second listener to the adapter, which would have fed every reply in twice.
- SYS > BUILD has a LINK LOG: each drop with its cause (Bluetooth dropped or adapter stopped answering) and what was going on at that moment (waiting on RAVEN, mic open, voice playing, app in background), plus how long the reconnect took. Kept on the tablet.
- ODO: the baseline import now reads `odometer_mi` as well as `odometer_mi_approx` and keeps the higher one; it used to read only the approx field. A baseline that was already imported with a higher `odometer_mi` is fixed on start-up. Numbers with commas ("113,893") are accepted, and a file that won't parse says why.
- Tap ODO on the DASH to correct it (opens the MAINT odometer form). EXPORT writes `odometer_mi` and the date.
- RAVEN is told the trans temp is an estimate that read 205 against the cluster's 102 at idle on Dec 19, and that the odometer is the MAINT number plus miles driven, not read from the truck.

## Phase 0 test page: OBDb SIGNALS probe (Dec 19)
- New OBDb SIGNALS button and table on the Phase 0 page. It reads, in rotation alongside the gauges, the Ram 1500 signals from the OBDb dataset (github.com/OBDb/Ram-1500, CC BY-SA 4.0) that apply up to 2017: current/target gear (TCM 22 5503, 5504, 3C22; PCM A0A0, A09F), converter lock, 14 transmission temperature candidates on the TCM and PCM, oil pressure and oil temp (PCM 22 022A, 21 62, 21 2D, 22 069F), odometer (PCM 22 03BC, 043B, PID A6), total engine run time (PID 7F), MDS active and tire pressures (742 22 A077).
- Each row shows the decoded value in °F, psi or miles, the raw reply, and how many times it answered. IDs that never answer are asked less often.
- MARK now also takes the gear and odometer from the cluster and saves the OBDb values with each mark. The export carries the OBDb results.
- Read-only: Mode 01, 21 and 22 requests only.

## dash v1.2.1: RAVEN tells a truck question from conversation (Dec 19)
- The tablet sorts what you say into three kinds before RAVEN answers: a truck question ("how's the trans?"), an outside question ("weather in Moab?", "nearest gas station"), or conversation ("copy that, thank you RAVEN"). Truck questions get "Analyzing truck's data now.", outside questions get "Let me look into that, Commander.", and conversation gets no filler line.
- RAVEN is told the guess and can overrule it. New personality notes in her prompt: a calm, dry-witted co-pilot who varies her wording, keeps conversation short and in character, and doesn't recite truck data unless something needs attention.
- She can't browse the web yet, so for live outside information (weather, news, hours) she says so instead of guessing.
- Worker prompt changed: needs a paste-and-deploy.

## dash v1.2: DASH laid out by priority, bolder tabs (Dec 19)
- Top row is what you glance at: RPM (big number plus the bar ladder), GEAR (one big segment digit), engine LOAD (big number plus a bar) and TRANS TEMP (largest number on the screen, with its trend line).
- Oil pressure, oil temp, coolant, battery and fuel sit in a quieter strip along the bottom: smaller numbers, no glow, no trend line. They still turn orange or red and RAVEN still speaks up when one goes out of range.
- Speed and odometer are small in the bottom-right corner (the analog cluster has them).
- Gear in live mode is worked out from rpm and speed (8HP70 ratios, 3.21 axle, 37s), marked CALC. It shows "-" when stopped, below 4 mph, or while the converter is slipping too much to tell.
- Left tabs are bigger and heavier (19 px bold instead of 12 px thin), brighter when not selected, and the selected tab is a solid block. The rail is a little wider and the buttons fill its height.
- Big numbers use the bold Chakra Petch face for sunlight and sunglasses.
- On 16:9 screens SYS drops its heading so it still fits without scrolling.

## dash v1.1.1: updates load cleanly (Dec 19)
- The offline cache now skips the browser cache when it fetches app files. GitHub Pages lets a browser keep files for 10 minutes, so right after an update the tablet could get the new page with old scripts (or the reverse) and fail to start.

## dash v1.1: RAVEN knows this truck, Commander, follow-up listening (Dec 19)
- RAVEN calls you Commander, never by name.
- Temperatures are just "degrees": she writes 182° and says "182 degrees". Fahrenheit is assumed, so she never says it. Alerts and the tablet voice follow the same rule.
- "Analyzing truck's data now." plays while she works on a question, so the wait isn't silent. In RAVEN's voice it plays from a saved clip (made once, alongside the alert clips), so it starts at once.
- Follow-up listening: after she finishes speaking an answer, the mic stays open for 7 seconds so you can reply without TALK. If you say nothing, it closes quietly. SYS > RAVEN VOICE > FOLLOW-UP turns it off.
- Every question now carries THIS truck: the baseline imported in MAINT (build, mods, deletes, service history, open issues, plans, electrical) plus how the dash reads it (which CAN messages give trans temp, oil temp, oil pressure, what can't be read). The baseline still lives only on the tablet.
- TPMS tile removed (TPMS isn't on the OBD port). TRANS TEMP now fills the freed space at double height; coolant and oil temp sit beside it, oil pressure, battery and fuel below. No tire alert, no LOW TIRE demo button; PRE-TRIP has "Tire pressures checked by hand" instead.
- Worker: new system prompt (Commander, degrees, use this truck's baseline) and the snapshot cap went from 12,000 to 16,000 characters. Needs a redeploy (see worker/README.md).

## dash v1.0.1: fit the Galaxy Tab Active3 (Dec 19)
- The dash now fills 16:10 screens edge to edge. The Tab Active3 is 1920×1200, which Chrome shows as about 1280×800, and the old 1280×720 layout left black bars above and below. The layout stays 1280 wide and grows from 720 up to 820 tall to match the screen, then scales to fit, so the page itself never scrolls either way.
- SYS no longer runs under the RAVEN bar (the Worker URL and token now sit side by side).
- MAINT schedule rows are a little tighter so the whole list fits at 16:10 without scrolling.
- SYS > BUILD shows the screen size, pixel ratio and layout size the tablet reports.
- PRE-TRIP's checklist (35 items) still scrolls inside its own panel on purpose.

## dash v1.0: Phase 1, live OBDLink CX (Dec 12)
- The dash reads the truck through the CX: speed, rpm, load, coolant, battery, fuel and intake air from standard PIDs, plus trans temp, oil temp and oil pressure from the truck's own CAN messages (310 byte 6, 2A0 bytes 3 and 2). Read-only.
- Boot screen: TAP TO CONNECT links the CX and wakes RAVEN in one tap. The Bluetooth picker shows only OBDLink adapters (SYS has PAIR A DIFFERENT ADAPTER). If Chrome remembers the CX, it links up on launch and the tap only wakes RAVEN's voice.
- Auto-reconnect while the app stays open: tries every 3 s for a minute, then every 10 s. RAVEN says "Welcome back, Commander. Link restored."
- Engine off: the adapter stays linked, gauges show "--" (no alerts), and they come back when the engine starts. Any reading older than 10 s is blanked.
- New OIL PRESS tile in place of intake air (low warning 12 psi, danger 6 psi, only with the engine running). Intake air stays in DIAG.
- DIAG reads real stored/pending codes and readiness monitors from the truck (once after connecting, and on RESCAN). Clearing codes is switched off in live mode for now. Misfire counters and freeze frames aren't read yet.
- Tires show "--" live: TPMS isn't on the OBD port. PRE-TRIP says to check them by hand.
- DEMO DRIVE is still on the boot screen and in SYS > DATA SOURCE.

## Phase 0 test page (Dec 12)
- Trans temp confirmed: CAN 310 byte 6, °C = 0.458 × raw − 13.6 (8 cluster readings over the Dec 6 and Dec 12 drives, within about ±9 °F of hand-read notes). The CAN DECODE panel uses it.
- Auto-reconnect: if the adapter drops (not DISCONNECT), the page reconnects to the same CX every 3 s for up to 5 minutes, with no picker, and carries on with the log and WATCH. The log is saved when the link drops and when the page is hidden.
- No more frozen values in the log: a gauge or CAN value that stops answering (engine off, link trouble) is left blank instead of repeating its last reading.

## dash v0.9.3 and RAVEN Worker hardening (Dec 4)
- Worker: device token still required everywhere, plus server-side limits and budgets in a KV namespace (per minute, per day, tokens, estimated dollars, spoken characters), a circuit breaker for usage spikes, and an emergency stop (`RAVEN_DISABLED`). Paid calls are refused if the KV binding is missing.
- Worker: fixed model allowlist and output cap, strict JSON checks with unknown fields rejected, size caps, 30 s timeouts, no retries, generic error messages, usage log per call (no question text), new `GET /usage` summary. `/health` reports maintenance and today's usage without spending.
- App: when RAVEN is in maintenance the TALK button hides and the greeting says so; local alerts keep running. Questions refused by a limit or maintenance aren't queued to retry. SAVE + TEST shows today's questions and cost.

## dash v0.9.2 (Dec 3)
- RAVEN now reads the start-up greeting aloud on the tablet. The greeting waits for a full tap (Android only allows sound from one), and that tap unlocks RAVEN's audio so the reply can play after the system check.
- If the tablet still blocks sound, RAVEN says "Tap anywhere to hear RAVEN" and plays it on the next tap.

## dash v0.9.1 (Dec 3)
- Start-up greeting on the first tap (browsers block sound before one): "Good morning/afternoon/evening Commander. All systems online and standing by."
- It checks for real: active alerts, signal, RAVEN link and server, RAVEN voice, trouble codes (live data only) and overdue service. It names up to three problems in place of "all systems online"; any extra go in the log.
- Footer button now reads TAP TO WAKE RAVEN.

## dash v0.9 (Dec 3)
- RAVEN reads alerts aloud after the chime: level, what, the reading and the first action ("Warning. Transmission temperature 224 degrees Fahrenheit. Grab a lower gear…").
- Offline alerts keep RAVEN's voice: the app records one RAVEN clip per alert and level (12 clips, once) and plays it when there's no signal or the voice is slow (4 s). Tablet voice is the last fallback.
- SYS TEST WARN / TEST DANGER now also speak a sample alert.
- Spoken forms: volts, percent, P S I, Tow Haul.

## dash v0.8.1 (Dec 3)
- RAVEN pronunciation: "°" is read as "degrees", "°F" as "degrees Fahrenheit", "mph" as "miles per hour". The screen keeps the short forms.
- Worker: RAVEN always uses Fahrenheit and writes speeds in mph.

## dash v0.8 (Dec 3)
- Voice: TALK button on the RAVEN footer for push-to-talk (Chrome speech recognition), and RAVEN reads its answers aloud.
- SYS > RAVEN VOICE: OFF, TABLET (built-in voice) or RAVEN (your ElevenLabs voice through the Worker, falling back to the tablet voice offline).
- Worker: new `/speak` route for ElevenLabs text-to-speech; `/health` reports whether the voice is set up.

## dash v0.7.1 (Dec 3)
- LOG business purposes are now Host clinic, Marketing event, Networking, Supply run, Other.

## dash v0.7 (Dec 3)
- Installable app: web app manifest, RIG//LINK icons, full-screen landscape launch.
- Service worker: the dash opens and reloads with no signal. App files load fresh when online (3.5 s timeout) and fall back to the saved copy offline. RAVEN calls are never cached.

## dash v0.6.1 (Dec 2)
- RAVEN is now officially Real-time Advisory Vehicle Engine Network: acronym in the README, the Worker's system prompt, the chat header and SYS.
- RAVEN theme: pulsing "eye" in the footer badge, boot line on start-up, and an ANALYZING sweep in hot pink while it thinks.

## dash v0.6 (Dec 2)
- RAVEN goes live: questions from the drawer (tap the footer) and the alert ASK button go to Claude through the RAVEN Worker, with a live truck snapshot (readings, trip, codes, maintenance due, open issues).
- Offline questions queue on the tablet and send when the signal returns.
- SYS > RAVEN LINK: Worker URL, device token, SAVE + TEST, NEW CONVERSATION.
- New `worker/`: Cloudflare Worker that holds the Anthropic key as a secret and checks the device token and origin.
- The layout no longer re-fits while typing, so the on-screen keyboard doesn't shrink the dash.

## dash v0.5.2 (Dec 2)
- Unlit speed segments dimmed for more contrast. New token `--rl-seg-ghost` in theme.css (0.5; lower = fainter).

## dash v0.5.1 (Dec 2)
- Fix: on screens smaller than 1280×720 CSS pixels (like the Lenovo Tab M8), the dash shifted down and right after loading. The canvas is now centred with a transform instead of grid centring, and refits on load, font load and rotation.

## dash v0.5 (Dec 2)
- LOG screen: current trip card (miles, time, peak trans temp, alerts), destination with remembered places, Work/Personal tag and business purpose, END + SAVE TRIP.
- Trip list with ALL / WORK / UNTAGGED filters and one-tap tagging on untagged trips. Sample trips clear on the first real save.
- Year summary (work, personal, untagged, work share) with an editable mileage rate and deduction estimate.
- IRS-style CSV export. EMAIL LOG placeholder for Phase 2.
- Saved trips add their miles to the MAINT odometer; the DASH odometer follows MAINT.

## dash v0.4 (Dec 2)
- PRE-TRIP screen: trip setup builds a checklist from live readings, DIAG codes and MAINT status; auto-checks, flagged items, verdict ring.
- Checking an inspection item (brakes, front end) logs it to MAINT.

## dash v0.3 (Dec 2)
- MAINT screen: severe-duty schedule, open issues, planned work, service history, mods.
- LOG SERVICE form, odometer edit, IMPORT BASELINE / EXPORT. Real truck data stays on the device, not in the repo.

## dash v0.2 (Dec 2)
- DIAG screen: stored, pending and permanent codes with notes and freeze frames; readiness monitors; misfire counters; PID explorer; code baseline; clear codes only when parked and confirmed.
- P0456 note carries the truck's EVAP repair history.

## dash v0.1 (Dec 2)
- DASH screen with the demo drive simulator, 7-segment speed, RPM ladder, gauges and sparklines, tire pressures, local alert rules, chimes, RAVEN footer with local responses, SYS settings and theme tokens.

## Phase 0 link test, update (Dec 6)
- Dec 6 WATCH drive decoded from broadcast CAN against the cluster: coolant = message 180 byte 1, minus 40 = °C (confirmed against the OBD coolant reading); oil pressure = 2A0 byte 2 × 4 kPa (55/56/38/39 psi against the cluster's 56/53/38/39); oil temp = 2A0 byte 3, minus 40 = °C (matched 190 and 192°F; the cold-start note didn't match); trans temp = most likely 310 byte 6 (the only value shaped like the trans warm-up, 42 → 174), scale estimated at about 0.48 × raw − 13.4 °C, to be confirmed.
- CAN DECODE panel shows these four live during WATCH, and they're read every step.
- MARK: type what the cluster shows and tap MARK; the exact time and raw bytes are saved in the export (`marks`).

## Phase 0 link test, update (Dec 5)
- WATCH TCM drive (Dec 5): none of the 58 single-frame TCM IDs tracks the cluster's trans temp (55 → 179°F). 2103 and 2106 drop to zero at a stop, so they're speeds, not temperatures. Trans temp must be elsewhere.
- PROBE now has a picker: PCM (7E0) 1000–2FFF, TCM 0000–0FFF + 3000–3FFF, or the original TCM 1000–2FFF.
- Multi-frame replies are joined, so long records (up to ~100 bytes) are captured in full.
- New quick probe: service 21 (older Chrysler read-by-local-ID, one byte, 00–FF) on both the TCM and PCM, about 2 minutes. Read-only.
- SNIFF CAN: listens (silent, sends nothing on the bus) for the messages the modules broadcast to each other and to the cluster, and lists every message ID heard at the OBD port (about 30 s). After a sniff, WATCH also records the latest frame of each one (stored as C<ID>), so trans temp, oil temp and oil pressure can be matched to the cluster on a drive.
- WATCH also tries TCM ID B010.
- First sniff (Dec 5): the OBD port carries broadcast traffic, 122 message IDs at idle, so the cluster's values should be readable directly. The PCM answers service 21 with about 110 data blocks; the TCM doesn't.
- WATCH keeps long records (over 8 bytes) in a separate change log instead of every sample, so exports stay small. The sniff list survives a reload.
- WATCH reads the four long TCM records (1035, 1036, 213D, 213E) and every ID any probe found, on the PCM as well (stored as P<ID>).

## Phase 0 link test, update (Dec 3)
- WATCH TCM: reads the 58 transmission IDs the probe found every few seconds while the gauges keep running, and saves them in the drive log, to spot trans temp by how it climbs on a drive.

## Phase 0 link test, update (Dec 2)
- PROBE TCM button: read-only Mode 22 sweep of the transmission module (7E1 → 7E9, IDs 1000–2FFF). Answered IDs are saved with coolant/intake/run time and included in the export, to find trans temp by comparing a cold and a warm run.
- Fix: codes are decoded per ECU. The truck's PCM and TCM both answer, and an empty reply from the second one was showing up as fake codes C0300 / C0700.
- Logging now starts automatically when the adapter connects, so EXPORT LOG is ready after a drive. STOP LOG still pauses it.

## Phase 0 link test (Dec 2)
- `index.html`: Web Bluetooth connection to the OBDLink CX, adapter init, supported PIDs, VIN, codes, live polling, GPS miles, IndexedDB recording, JSON export, read-only terminal, demo mode.
