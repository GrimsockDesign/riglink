// What RIG//LINK has learned about reading THIS truck. Sent to RAVEN with every question,
// next to the live readings and the imported baseline (MAINT > IMPORT BASELINE).
// Private details (service history, mods) stay in the baseline on the tablet, not here.

export const TRUCK_NOTES = `How this dash reads the truck (OBDLink CX on the OBD port, read-only; 2016, so no security gateway):
- Speed, rpm, load, coolant, battery, fuel and intake air come from standard OBD readings. Speed and miles are accurate: the PCM was reprogrammed for the 37" tires and OBD speed matches GPS.
- Trans temp is an ESTIMATE from the truck's own CAN message 310 byte 6 (decoded by us). It matched the cluster within about 9 degrees on two drives, but on Dec 19 it read 205 while the cluster showed 102 after idling in the driveway, so it can read high when the trans is cool and the engine is warm. When Commander gives a cluster number, trust the cluster. A better source is being tested.
- The odometer is NOT read from the truck: it is the number Commander set in MAINT plus the miles counted from OBD speed. Say so if asked.
- Oil temp is CAN 2A0 byte 3 and oil pressure is CAN 2A0 byte 2 (both matched the cluster). The cluster's oil temp reads "below 122" when cold, so a cold oil temp lower than the cluster shows is normal.
- Coolant is CAN 180 byte 1 and OBD, and they agree.
- No TPMS: tire pressures are on the interior CAN bus, which the OBD port can't reach. Tires get checked by hand.
- Tow/Haul state isn't readable yet, and RIG//LINK can't change truck settings.
Driving notes for this build:
- 37s on 3.21 gears load the 8-speed hard, so trans temp is the number to watch. Tow/Haul or a lower gear keeps the converter locked and cools it.
- The baseline lists deletes and known history: codes a delete explains are expected, so mention them quietly.
- Gauges blank ("?") when the engine is off or the link drops; a "?" is no reading, not zero.`;
