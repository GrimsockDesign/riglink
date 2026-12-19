// What kind of thing did the Commander just say? Decided on the tablet from the words alone, before RAVEN
// answers, so the right filler (or none) plays straight away. RAVEN also gets this guess and can overrule it.
//   truck: a question about the truck, its readings, codes, service or trip  -> "Analyzing truck's data now."
//   web:   general knowledge or the outside world (weather, places, how-to)  -> "Let me look into that."
//   chat:  conversation (thanks, copy that, hello, banter)                    -> no filler

export const FILLERS = { truck: "Analyzing truck's data now.", web: "Let me look into that, Commander." };

const TRUCK = /\b(truck|rig|engine|motor|trans(mission)?|temps?|temperature|hot|cool(ant|ing)?|oil|pressure|psi|batter(y|ies)|volt(s|age)?|alternator|charging|fuel|gas|tank|range|mpg|tires?|rpm|revs?|speed|mph|gears?|shift(ing)?|load|codes?|p0\d{3}|[pcbu]\d{4}|check engine|mil|light|warning|alert|danger|gauges?|readings?|sensors?|obd|adapter|link|maint(enance)?|service|due|overdue|brakes?|diff|differential|transfer case|coolant|belt|plugs?|filter|mileage|miles|odometer|odo|trip|pre-?trip|tow|haul|4wd|4x4|four wheel|idle|idling|evap|leak|misfire|running|healthy|status|systems?|driv(e|ing)|safe|torque|converter|lock ?up|how (are we|is she|we're|we are) (doing|looking))\b/i;
const PLACE = /\b(weather|forecast|news|score|who won|near(by| me)|closest|nearest|directions|distance to|how far)\b/i;
const BANTER = /\b(joke|funny|story|sing|what time is it|who are you|your name|you('re| are) (the best|awesome|great))\b/i;
const WEB = /\b(weather|forecast|rain|snow|wind|storm|news|score|game|who (is|was|won)|what('s| is) the (capital|population|time in)|when (is|does|did)|where('s| is)|near(by| me)?|closest|nearest|open (now|today|until)|hours|price|cost|how much (is|does|are)|look (it )?up|search|google|define|definition|meaning of|history of|directions|how far|distance to|recipe|translate|convert)\b/i;
const CHAT = /^(ok(ay)?|k|copy( that)?|roger( that)?|10-?4|got it|understood|affirmative|negative|thanks?|thank you|thx|cheers|appreciate (it|that)|nice|great|awesome|perfect|cool|sweet|excellent|good (job|work|call|stuff)|well done|hello|hi|hey|yo|good (morning|afternoon|evening|night)|morning|night|goodnight|how are you|how('s| is) it going|what('s| is) up|you there|are you there|stand ?by|never ?mind|that('s| is) all|that('ll| will) do|carry on|as you were|dismissed|later|bye|see you|lol|haha|ha)\b/i;

export function classify(text) {
  const t = String(text || "").trim().toLowerCase().replace(/\braven\b[,.!]?/g, "").replace(/[“”"]/g, "").trim();
  if (!t) return "chat";
  const words = t.split(/\s+/).length;
  const truck = TRUCK.test(t), web = WEB.test(t);
  // "copy that, thank you" / "good morning RAVEN": short and social, with nothing to look up.
  if (CHAT.test(t) && !truck && !web) return "chat";
  if (CHAT.test(t) && words <= 6 && !/\?|\b(what|how('s| is| are)? (the|my|we|she|it)|check|tell me|give me)\b/.test(t)) return "chat";
  if (PLACE.test(t)) return "web"; // "nearest gas station" is a place, not the fuel gauge
  if (truck) return "truck";
  if (BANTER.test(t)) return "chat";
  if (web) return "web";
  // A question about something else is general knowledge; a short remark is conversation.
  if (/\?$|^(what|who|when|where|why|how|which|is|are|can|could|should|do|does|did|will|would|tell me|explain)\b/.test(t)) return words <= 3 ? "chat" : "web";
  return "chat";
}
