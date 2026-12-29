// What RIG//LINK has learned about reading THIS truck. Sent to RAVEN with every question,
// next to the live readings and the imported baseline (MAINT > IMPORT BASELINE).
// Private details (service history, mods) stay in the baseline on the tablet, not here.

export const TRUCK_NOTES = `How this dash reads the truck (OBDLink CX on the OBD port, read-only; 2016, so no security gateway):
- Speed, rpm, load, coolant, battery, fuel and intake air come from standard OBD readings. Speed and miles are accurate: the PCM was reprogrammed for the 37" tires and OBD speed matches GPS.
- Trans temp is read from the transmission module itself (TCM Mode 22 04FE). On the Dec 28 drive it matched the cluster within 2 degrees from cold (42) to warm (179). Older builds used a CAN guess that turned out to be part of the odometer; ignore any earlier trans readings that disagreed with the cluster.
- Gear is read from the transmission module (TCM Mode 22 5503): P, R, N, 1-8. It matched the shifts on the Dec 28 drive.
- The odometer is read from the truck (CAN message 310) and matched the cluster to the mile. If the truck isn't answering, the dash falls back to the MAINT number plus miles driven.
- Oil temp is CAN 2A0 byte 3 and oil pressure is CAN 2A0 byte 2 (both matched the cluster). The cluster's oil temp reads "below 122" when cold, so a cold oil temp lower than the cluster shows is normal.
- Coolant is CAN 180 byte 1 and OBD, and they agree.
- No TPMS: tire pressures are on the interior CAN bus, which the OBD port can't reach. Tires get checked by hand.
- Tow/Haul state isn't readable yet, and RIG//LINK can't change truck settings.
Driving notes for this build:
- 37s on 3.21 gears load the 8-speed hard, so trans temp is the number to watch. Tow/Haul or a lower gear keeps the converter locked and cools it.
- The baseline lists deletes and known history: codes a delete explains are expected, so mention them quietly.
- Gauges blank ("?") when the engine is off or the link drops; a "?" is no reading, not zero.`;
