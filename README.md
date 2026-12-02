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
