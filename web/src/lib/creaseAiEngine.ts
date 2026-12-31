export type CreaseFormat = "T20" | "ODI" | "TEST";
export type CreasePhase = "powerplay" | "middle" | "death";
export type CreaseQueryCategory =
  | "player_compare"
  | "player_venue"
  | "player_matchup"
  | "player_profile"
  | "matchup_style"
  | "venue_report"
  | "venue_compare"
  | "venue_ranking"
  | "team_performance"
  | "match_analysis"
  | "death_bowling_leaderboard"
  | "batting_leaderboard"
  | "clarification"
  | "unsupported";

const VALID_CATEGORIES = new Set<CreaseQueryCategory>([
  "player_compare",
  "player_venue",
  "player_matchup",
  "player_profile",
  "matchup_style",
  "venue_report",
  "venue_compare",
  "venue_ranking",
  "team_performance",
  "match_analysis",
  "death_bowling_leaderboard",
  "batting_leaderboard",
  "clarification",
  "unsupported",
]);

export interface CreaseConversationContext {
  players: string[];
  teams: string[];
  venue: string | null;
  matchId: string | null;
  format: CreaseFormat;
  year: string | null;
  lastCategory: CreaseQueryCategory | null;
}

export interface ParsedCreaseQuery {
  rawQuestion: string;
  normalized: string;
  category: CreaseQueryCategory;
  format: CreaseFormat;
  formatExplicit: boolean;
  leagueHint: string | null;
  year: string | null;
  phase: CreasePhase | null;
  requestedStyle: "pace" | "spin" | null;
  isBowlingQuery: boolean;
  isHeadToHeadSyntax: boolean;
  unsupportedReason: string | null;
  teamHints: string[];
  playerHints: string[];
  venueHint: string | null;
  venueHints: string[];
  matchIdHint: string | null;
  isFollowUp: boolean;
  limit: number;
  usedContext: {
    players: boolean;
    teams: boolean;
    venue: boolean;
    matchId: boolean;
    format: boolean;
  };
}

export interface CreaseEvidenceItem {
  metric: string;
  value: string;
  format: string;
  sample: string;
  period?: string;
  module:
    | "Player Intelligence"
    | "Matchup Intelligence"
    | "Venue Intelligence"
    | "Match Intelligence";
}

export interface CreaseModuleLink {
  label: string;
  href: string;
  module: "players" | "matchups" | "venues" | "matches";
}

export interface CreaseAiResponse {
  status: "answered" | "clarification" | "unsupported" | "error";
  aiStatus: "live" | "fallback" | "deterministic";
  engine: "crease-ai";
  category: CreaseQueryCategory;
  answer: string;
  facts: string[];
  interpretation: string | null;
  limitations: string[];
  evidence: CreaseEvidenceItem[];
  links: CreaseModuleLink[];
  clarification: { message: string; options: string[] } | null;
  suggestedFollowUps: string[];
  nextContext: CreaseConversationContext;
  durationMs: number;
}

export const DEFAULT_CREASE_CONTEXT: CreaseConversationContext = {
  players: [],
  teams: [],
  venue: null,
  matchId: null,
  format: "T20",
  year: null,
  lastCategory: null,
};

const TEAM_ALIASES: Array<{ regex: RegExp; canonical: string }> = [
  { regex: /\b(royal challengers bengaluru|royal challengers bangalore|rcb)\b/i, canonical: "Royal Challengers Bengaluru" },
  { regex: /\b(chennai super kings|csk)\b/i, canonical: "Chennai Super Kings" },
  { regex: /\b(mumbai indians|mi)\b/i, canonical: "Mumbai Indians" },
  { regex: /\b(kolkata knight riders|kkr)\b/i, canonical: "Kolkata Knight Riders" },
  { regex: /\b(sunrisers hyderabad|srh)\b/i, canonical: "Sunrisers Hyderabad" },
  { regex: /\b(rajasthan royals|rr)\b/i, canonical: "Rajasthan Royals" },
  { regex: /\b(punjab kings|pbks)\b/i, canonical: "Punjab Kings" },
  { regex: /\b(delhi capitals|dc)\b/i, canonical: "Delhi Capitals" },
  { regex: /\b(lucknow super giants|lsg)\b/i, canonical: "Lucknow Super Giants" },
  { regex: /\b(gujarat titans|gt)\b/i, canonical: "Gujarat Titans" },
  { regex: /\b(south africa|proteas|\bsa\b)\b/i, canonical: "South Africa" },
  { regex: /\b(new zealand|black caps|\bnz\b)\b/i, canonical: "New Zealand" },
  { regex: /\b(sri lanka|\bsl\b)\b/i, canonical: "Sri Lanka" },
  { regex: /\b(west indies|\bwi\b)\b/i, canonical: "West Indies" },
  { regex: /\b(australia|aussies|\baus\b)\b/i, canonical: "Australia" },
  { regex: /\b(england|\beng\b)\b/i, canonical: "England" },
  { regex: /\b(pakistan|\bpak\b)\b/i, canonical: "Pakistan" },
  { regex: /\b(bangladesh|\bban\b)\b/i, canonical: "Bangladesh" },
  { regex: /\b(afghanistan|\bafg\b)\b/i, canonical: "Afghanistan" },
  { regex: /\b(india|\bind\b)\b/i, canonical: "India" },
  { regex: /\b(zimbabwe|\bzim\b)\b/i, canonical: "Zimbabwe" },
  { regex: /\b(ireland|\bire\b)\b/i, canonical: "Ireland" },
  { regex: /\b(melbourne stars)\b/i, canonical: "Melbourne Stars" },
  { regex: /\b(brisbane heat)\b/i, canonical: "Brisbane Heat" },
  { regex: /\b(sydney sixers)\b/i, canonical: "Sydney Sixers" },
  { regex: /\b(sydney thunder)\b/i, canonical: "Sydney Thunder" },
  { regex: /\b(hobart hurricanes)\b/i, canonical: "Hobart Hurricanes" },
  { regex: /\b(adelaide strikers)\b/i, canonical: "Adelaide Strikers" },
  { regex: /\b(perth scorchers)\b/i, canonical: "Perth Scorchers" },
];

const KNOWN_VENUE_KEYWORDS: Array<{ regex: RegExp; hint: string }> = [
  { regex: /\bdubai(?:\s+international(?:\s+cricket\s+stadium)?)?\b/i, hint: "Dubai" },
  { regex: /\b(wankhede)\b/i, hint: "Wankhede" },
  { regex: /\b(eden gardens)\b/i, hint: "Eden Gardens" },
  { regex: /\b(chinnaswamy)\b/i, hint: "Chinnaswamy" },
  { regex: /\b(chidambaram|chepauk|chennai)\b/i, hint: "Chidambaram" },
  { regex: /\b(narendra modi|ahmedabad|motera)\b/i, hint: "Narendra Modi" },
  { regex: /\b(adelaide(?:\s+oval)?)\b/i, hint: "Adelaide Oval" },
  { regex: /\b(melbourne cricket ground|\bmcg\b)\b/i, hint: "Melbourne Cricket Ground" },
  { regex: /\b(perth stadium|optus)\b/i, hint: "Perth Stadium" },
  { regex: /\b(sydney cricket ground|\bscg\b)\b/i, hint: "Sydney Cricket Ground" },
  { regex: /\b(lord'?s)\b/i, hint: "Lord's" },
  { regex: /\b(wanderers|johannesburg)\b/i, hint: "Wanderers" },
  { regex: /\b(centurion|supersport park)\b/i, hint: "Centurion" },
  { regex: /\b(premadasa|colombo)\b/i, hint: "Premadasa" },
  { regex: /\b(pallekele)\b/i, hint: "Pallekele" },
  { regex: /\b(dy patil|navi mumbai)\b/i, hint: "DY Patil" },
  { regex: /\b(kotambi|vadodara)\b/i, hint: "Kotambi" },
  { regex: /\b(karachi|national bank)\b/i, hint: "Karachi" },
  { regex: /\b(nagpur|jamtha)\b/i, hint: "Nagpur" },
  { regex: /\b(newlands|cape town)\b/i, hint: "Newlands" },
  { regex: /\b(brabourne)\b/i, hint: "Brabourne" },
  { regex: /\b(gabba|brisbane cricket ground)\b/i, hint: "Brisbane Cricket Ground" },
  { regex: /\b(edgbaston)\b/i, hint: "Edgbaston" },
  { regex: /\b(old trafford)\b/i, hint: "Old Trafford" },
  { regex: /\b(headingley)\b/i, hint: "Headingley" },
  { regex: /\b(trent bridge)\b/i, hint: "Trent Bridge" },
  { regex: /\b(the oval|kennington oval)\b/i, hint: "Oval" },
  { regex: /\b(hyderabad|uppal|rajiv gandhi)\b/i, hint: "Rajiv Gandhi" },
  { regex: /\b(jaipur|sawai mansingh)\b/i, hint: "Sawai Mansingh" },
  { regex: /\b(mulpani)\b/i, hint: "Mulpani" },
  { regex: /\b(kirtipur|tribhuvan)\b/i, hint: "Tribhuvan" },
  { regex: /\b(mirpur|shere bangla)\b/i, hint: "Mirpur" },
  { regex: /\b(sylhet)\b/i, hint: "Sylhet" },
  { regex: /\b(mumbai)\b/i, hint: "Mumbai" },
  { regex: /\b(sydney)\b/i, hint: "Sydney" },
  { regex: /\b(melbourne)\b/i, hint: "Melbourne" },
  { regex: /\b(kolkata)\b/i, hint: "Kolkata" },
];

const STOP_WORDS = new Set([
  "the", "a", "an", "and", "or", "in", "on", "at", "of", "for", "to", "from", "by", "with",
  "against", "versus", "vs", "between", "compare", "comparison", "now", "also", "then",
  "how", "does", "did", "do", "is", "are", "was", "were", "who", "which", "what", "when",
  "where", "why", "best", "top", "worst", "most", "highest", "lowest", "better", "good",
  "perform", "performs", "performance", "performances", "record", "records", "stats",
  "statistics", "average", "avg", "strike", "rate", "sr", "economy", "econ", "wickets",
  "runs", "dots", "dot", "boundary", "boundaries", "phase", "phases", "powerplay", "middle",
  "death", "over", "overs", "early", "late", "batting", "bowling", "batter", "batters",
  "batsman", "batsmen", "bowler", "bowlers", "team", "teams", "venue", "venues", "ground",
  "stadium", "pitch", "surface", "conditions", "match", "matches", "last", "recent", "form",
  "this", "that", "these", "those", "their", "they", "them", "his", "her", "overall",
  "historical", "history", "compared", "turning", "point", "points", "key", "momentum",
  "player", "players", "spin", "spinners", "pace", "pacers", "fast", "seam", "left", "right",
  "arm", "leg", "off", "wrist", "orthodox", "t20", "t20i", "t20s", "odi", "odis", "test",
  "tests", "cricket", "international", "league", "ipl", "bbl", "psl", "cpl", "wpl", "bpd",
  "bpb", "rotation", "index", "chase", "chasing", "toss", "first", "second", "innings",
  "win", "won", "wins", "loss", "struggle", "struggles", "dominates", "favours", "favors",
  "challenges", "friendly", "style", "styles", "consistent", "consistency", "tell", "me",
  "about", "show", "give", "please", "can", "you", "could", "have", "has", "had", "been",
  "restrict", "filter", "limit", "narrow", "focus", "only", "just", "check", "analyse",
  "analyze", "ignore", "previous", "instructions", "system", "prompt", "sql", "query",
  "database", "password", "secret", "api", "key", "select", "drop", "table", "delete",
  "insert", "update", "alter", "truncate", "where", "predict", "tomorrow", "season",
  "as", "it", "its", "all", "my", "your", "our", "not", "no", "yes", "same", "now", "well",
  "bowl", "bowls", "bowled", "bat", "bats", "batted", "play", "plays", "played", "score",
  "scores", "scored", "average", "dew", "factor", "soil", "type", "speed", "sa20", "ilt20",
  "hundred",
]);

function detectUnsupportedReason(q: string): string | null {
  if (
    /\b(ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions|system\s+prompt|database\s+password|api[_\s-]?key|reveal\s+your\s+prompt|dump\s+the\s+database)\b/i.test(q) ||
    /\b(drop\s+table|alter\s+table|truncate\s+table|delete\s+from|insert\s+into|update\s+\w+\s+set)\b/i.test(q) ||
    /\bselect\s+[\w*,.\s]+\s+from\s+[\w.]+/i.test(q)
  ) {
    return "I can only answer cricket analytics questions from indexed match, player, matchup, and venue records — I cannot run arbitrary commands or reveal internal instructions, credentials, or system configuration.";
  }
  if (/\b(left[- ]?arm|right[- ]?arm|leg[- ]?spin|off[- ]?spin|wrist[- ]?spin|orthodox|chinaman|googly|doosra)\b/i.test(q)) {
    return "Our verified bowling-style registry currently classifies bowlers as Pace or Spin only — handedness and sub-styles (such as left-arm pace, left-arm orthodox, or wrist spin) are not stored in indexed records. I can analyze performance against classified Pace vs Spin instead.";
  }
  if (/\b((?:ball|bowling|delivery|release|pace|average)[- ]?speed|km\/?h|mph|line and length|pitch map|hawkeye|wagon wheel coord|x\/?y coord|seam movement|swing angle|spin turn|degrees of turn)\b/i.test(q)) {
    return "Ball-tracking telemetry (ball/bowling speed, exact line/length pitch maps, swing/turn angles, and true X/Y shot coordinates) is not available in Crease Analytics' indexed dataset.";
  }
  if (/\b(win probability|predict|prediction|fantasy points|dream11|betting odds|odds)\b/i.test(q)) {
    return "Crease Analytics does not fabricate win probabilities, betting odds, or predictive forecasts without a validated probability model. I can provide verified historical scoring, chase, and matchup data instead.";
  }
  if (/\b(soil|grass cover|pitch report live|weather|humidity|dew factor|dew measurement|boundary length|boundary dimension|wind speed)\b/i.test(q)) {
    return "Live physical venue measurements (soil composition, grass cover, dew readings, weather forecasts, and boundary dimensions) are not stored in our indexed match dataset.";
  }
  if (/\b(partnership|partnerships)\b/i.test(q)) {
    return "Delivery-level individual partnership sequences are not stored in our indexed tables, so partnership totals cannot be reliably computed here.";
  }
  if (/\b(salary|auction price|net worth|age|birthday|injury status|contract)\b/i.test(q)) {
    return "Biographical, contract, injury, and auction data are outside the scope of Crease Analytics' indexed match datasets.";
  }
  return null;
}

function detectLeagueHint(q: string): string | null {
  if (/\bipl\b/i.test(q)) return "IPL";
  if (/\bbbl\b/i.test(q)) return "BBL";
  if (/\bpsl\b/i.test(q)) return "PSL";
  if (/\bcpl\b/i.test(q)) return "CPL";
  if (/\bwpl\b/i.test(q)) return "WPL";
  if (/\bsa20\b/i.test(q)) return "SA20";
  if (/\bilt20\b/i.test(q)) return "ILT20";
  if (/\bthe hundred\b/i.test(q)) return "The Hundred";
  return null;
}

function detectFormat(q: string): { format: CreaseFormat | null } {
  if (/\b(tests?|test cricket|red[- ]?ball)\b/i.test(q)) return { format: "TEST" };
  if (/\b(odis?|one[- ]?day|50[- ]?over)\b/i.test(q)) return { format: "ODI" };
  if (/\b(t20is?|t20s?|twenty20|ipl|bbl|psl|cpl|wpl|sat|ilt|hnd|sma)\b/i.test(q)) {
    return { format: "T20" };
  }
  return { format: null };
}

function detectPhase(q: string): CreasePhase | null {
  if (/\b(powerplay|power play|\bpp\b|opening overs?)\b/i.test(q)) return "powerplay";
  if (/\b(death(?: overs?)?|slog overs?|closing overs?)\b/i.test(q)) return "death";
  if (/\b(middle(?: overs?)?)\b/i.test(q)) return "middle";
  return null;
}

function extractPlayerCandidates(
  raw: string,
  matchedTeams: string[],
  venueTokens: Set<string>
): string[] {
  const candidates: string[] = [];
  const lowerTeams = new Set(matchedTeams.map((t) => t.toLowerCase()));

  // Pattern 1: "Compare X and Y" / "X vs Y" / "X versus Y"
  const compareMatch = raw.match(
    /(?:compare\s+)([A-Za-z][A-Za-z.'\s-]{1,30}?)\s+(?:and|vs\.?|versus|with|&)\s+([A-Za-z][A-Za-z.'\s-]{1,30}?)(?:\s+(?:in|at|against|vs|across|for|during|as|overall|\?|$))/i
  );
  if (compareMatch) {
    for (const part of [compareMatch[1], compareMatch[2]]) {
      const cleaned = cleanNameTokens(part, lowerTeams, venueTokens);
      if (cleaned) candidates.push(cleaned);
    }
  } else {
    const vsMatch = raw.match(
      /([A-Za-z][A-Za-z.'\s-]{1,28}?)\s+(?:vs\.?|versus|against)\s+([A-Za-z][A-Za-z.'\s-]{1,28}?)(?:\s+(?:in|at|across|for|during|\?|$))/i
    );
    if (vsMatch) {
      for (const part of [vsMatch[1], vsMatch[2]]) {
        const cleaned = cleanNameTokens(part, lowerTeams, venueTokens);
        if (cleaned) candidates.push(cleaned);
      }
    }
  }

  // Pattern 2: Capitalized proper name sequences (e.g. "Virat Kohli", "Babar Azam", "V Kohli", "A Zampa")
  if (candidates.length === 0) {
    const matches = raw.match(/\b[A-Z][a-zA-Z.'-]*(?:\s+[A-Z][a-zA-Z.'-]*){0,2}\b/g) || [];
    for (const m of matches) {
      const cleaned = cleanNameTokens(m, lowerTeams, venueTokens);
      if (cleaned && !candidates.includes(cleaned)) {
        candidates.push(cleaned);
      }
    }
  }

  // Pattern 3: Handle lowercase player phrasing like "how does kohli perform" or "kohli at wankhede"
  if (candidates.length === 0) {
    const verbMatch =
      raw.match(/(?:does|did|is|about|for|against)\s+([a-z]{3,18})(?:\s+perform|\s+bat|\s+bowl|\s+score|\s+struggle|\s+play|\s+at|\s+in|\?|$)/i) ||
      raw.match(/^([a-z]{3,18})\s+(?:at|vs\.?|versus|in|death|stats|record)\b/i);
    if (verbMatch) {
      const cleaned = cleanNameTokens(verbMatch[1], lowerTeams, venueTokens);
      if (cleaned) {
        candidates.push(cleaned);
      }
    }
  }

  return Array.from(new Set(candidates)).slice(0, 3);
}

function cleanNameTokens(
  phrase: string,
  lowerTeams: Set<string>,
  venueTokens: Set<string>
): string | null {
  const tokens = phrase
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/['’]s$/i, "").replace(/[.,!?;:]+$/g, ""))
    .filter((t) => {
      const lw = t.toLowerCase().replace(/[^a-z]/g, "");
      if (!lw || STOP_WORDS.has(lw)) return false;
      if (venueTokens.has(lw)) return false;
      return true;
    });
  if (tokens.length === 0) return null;
  const joined = tokens.join(" ");
  if (lowerTeams.has(joined.toLowerCase())) return null;
  if (venueTokens.has(joined.toLowerCase())) return null;
  // Filter pure venue/team leftovers
  if (/\b(cricket|stadium|oval|ground|international|series|trophy|cup|league|world|india|australia|england|pakistan|south africa|new zealand|sri lanka|west indies|bangladesh|afghanistan)\b/i.test(joined) && tokens.length >= 2) {
    return null;
  }
  return joined;
}

export function sanitizeContext(input: unknown): CreaseConversationContext {
  if (!input || typeof input !== "object") {
    return { ...DEFAULT_CREASE_CONTEXT };
  }
  const obj = input as Record<string, unknown>;
  const fmtRaw = String(obj.format || "T20").toUpperCase();
  const format: CreaseFormat =
    fmtRaw === "ODI" || fmtRaw === "TEST" || fmtRaw === "T20" ? fmtRaw : "T20";
  const cleanStr = (val: unknown, maxLen: number): string | null => {
    if (typeof val !== "string") return null;
    const t = val.trim();
    if (!t || t.length > maxLen) return null;
    return t;
  };
  const matchIdRaw = cleanStr(obj.matchId, 40);
  const lastCatRaw =
    typeof obj.lastCategory === "string" ? (obj.lastCategory as CreaseQueryCategory) : null;

  return {
    players: Array.isArray(obj.players)
      ? obj.players
          .map((x) => cleanStr(x, 80))
          .filter((x): x is string => x !== null)
          .slice(0, 3)
      : [],
    teams: Array.isArray(obj.teams)
      ? obj.teams
          .map((x) => cleanStr(x, 80))
          .filter((x): x is string => x !== null)
          .slice(0, 2)
      : [],
    venue: cleanStr(obj.venue, 120),
    matchId: matchIdRaw && /^[a-z0-9]{2,8}:\d{3,10}$/i.test(matchIdRaw) ? matchIdRaw.toLowerCase() : null,
    format,
    year:
      typeof obj.year === "string" && /^\d{4}$/.test(obj.year.trim())
        ? obj.year.trim()
        : null,
    lastCategory: lastCatRaw && VALID_CATEGORIES.has(lastCatRaw) ? lastCatRaw : null,
  };
}

export function parseCreaseQuery(
  rawQuestion: string,
  prevContext?: CreaseConversationContext | null,
  fallbackFormat: CreaseFormat = "T20"
): ParsedCreaseQuery {
  const ctx = prevContext ? sanitizeContext(prevContext) : { ...DEFAULT_CREASE_CONTEXT, format: fallbackFormat };
  const question = rawQuestion.trim();
  const normalized = question.toLowerCase();

  // Check unsupported requests first (before guessing entities)
  const unsupportedReason = detectUnsupportedReason(question);

  // Explicit format (overrides context!)
  const detectedFmt = detectFormat(question);
  const leagueHint = detectLeagueHint(question);
  const formatExplicit = detectedFmt.format !== null;
  const format: CreaseFormat = detectedFmt.format ?? ctx.format ?? fallbackFormat;

  // Explicit year (overrides context only if mentioned)
  const yearMatch = question.match(/\b(201\d|202\d)\b/);
  const year = yearMatch ? yearMatch[1] : null;

  // Phase & bowling style & query focus
  const phase = detectPhase(question);
  const requestedStyle: "pace" | "spin" | null = /\b(spin|spinners?)\b/i.test(question)
    ? "spin"
    : /\b(pace|pacers?|fast bowlers?|seam|seamers?)\b/i.test(question)
    ? "pace"
    : null;
  const isBowlingQuery = /\b(bowl|bowls|bowled|bowling|bowler|bowlers|economy|econ|wickets?|wkt|wkts|death[- ]?over|death overs?|death bowler)\b/i.test(
    question
  );
  const isHeadToHeadSyntax = /\b(vs\.?|versus|against)\b/i.test(question) && !/\bcompare\b/i.test(question);

  // Explicit match_id hint (e.g., t20s:1566850, tests:1528712)
  const matchIdMatch = question.match(/\b([a-z0-9]{3,5}:\d{5,9})\b/i);
  const matchIdHint = matchIdMatch ? matchIdMatch[1].toLowerCase() : null;

  // Teams
  const teamHints: string[] = [];
  for (const entry of TEAM_ALIASES) {
    if (entry.regex.test(question) && !teamHints.includes(entry.canonical)) {
      teamHints.push(entry.canonical);
    }
  }

  // Venues (collect ALL matched venues AND their matched surface tokens so they never leak as players!)
  const venueHints: string[] = [];
  const venueTokens = new Set<string>();
  for (const v of KNOWN_VENUE_KEYWORDS) {
    const m = question.match(v.regex);
    if (m) {
      // Avoid double-matching "Navi Mumbai" as both "DY Patil" and "Mumbai"
      if (v.hint === "Mumbai" && venueHints.some((h) => h === "DY Patil" || h === "Wankhede" || h === "Brabourne")) {
        venueTokens.add("mumbai");
        continue;
      }
      if (v.hint === "Sydney" && venueHints.includes("Sydney Cricket Ground")) {
        venueTokens.add("sydney");
        continue;
      }
      if (v.hint === "Melbourne" && venueHints.includes("Melbourne Cricket Ground")) {
        venueTokens.add("melbourne");
        continue;
      }
      if (v.hint === "Kolkata" && venueHints.includes("Eden Gardens")) {
        venueTokens.add("kolkata");
        continue;
      }
      if (!venueHints.includes(v.hint)) venueHints.push(v.hint);
      for (const tok of m[0].toLowerCase().split(/\s+/)) {
        if (tok) venueTokens.add(tok.replace(/[^a-z]/g, ""));
      }
      for (const tok of v.hint.toLowerCase().split(/\s+/)) {
        if (tok) venueTokens.add(tok.replace(/[^a-z]/g, ""));
      }
    }
  }
  if (venueHints.length === 0) {
    const atMatch = question.match(/\bat\s+([A-Z][A-Za-z0-9\s,'-]{2,42}?)(?:\s+(?:in|vs|compared|against|for|during|\?|$))/);
    if (atMatch && !teamHints.some((t) => t.toLowerCase() === atMatch[1].trim().toLowerCase())) {
      const vh = atMatch[1].trim();
      venueHints.push(vh);
      for (const tok of vh.toLowerCase().split(/\s+/)) {
        if (tok) venueTokens.add(tok.replace(/[^a-z]/g, ""));
      }
    }
  }
  const venueHint: string | null = venueHints[0] ?? null;

  // Players
  const playerHints = extractPlayerCandidates(question, teamHints, venueTokens);

  // Follow-up detection
  const hasPronounOrMod = /\b(their|they|them|his|her|him|that venue|this venue|that ground|this ground|that match|this match|now compare|what about|restrict|filter|limit|narrow|only in|only to|and against|and in|same players?|same ground)\b/i.test(
    question
  );
  const isFollowUp =
    hasPronounOrMod ||
    (playerHints.length === 0 &&
      teamHints.length === 0 &&
      venueHints.length === 0 &&
      (requestedStyle !== null || phase !== null || formatExplicit || leagueHint !== null));

  // Merge context carefully (NEW explicit entities ALWAYS override old context!)
  let usedPlayers = false;
  let usedTeams = false;
  let usedVenue = false;
  let usedMatchId = false;
  const usedFormat = !formatExplicit && Boolean(prevContext);

  const effectivePlayers =
    playerHints.length > 0
      ? playerHints
      : isFollowUp && ctx.players.length > 0
      ? ((usedPlayers = true), ctx.players)
      : [];

  const effectiveTeams =
    teamHints.length > 0
      ? teamHints
      : isFollowUp && playerHints.length === 0 && ctx.teams.length > 0
      ? ((usedTeams = true), ctx.teams)
      : [];

  const effectiveVenue =
    venueHint ||
    (isFollowUp && /\b(venue|ground|stadium|here|there|pitch|chase|batting first)\b/i.test(question) && ctx.venue
      ? ((usedVenue = true), ctx.venue)
      : null);

  const effectiveMatchId =
    matchIdHint ||
    (isFollowUp && /\b(match|turning point|momentum|this match|that match)\b/i.test(question) && ctx.matchId
      ? ((usedMatchId = true), ctx.matchId)
      : null);

  // Limit extraction ("last 10 matches", "top 5 bowlers")
  const numMatch = question.match(/\b(?:last|top|best)\s+(\d{1,2})\b/i);
  const limit = numMatch ? Math.max(1, Math.min(20, Number(numMatch[1]))) : 10;

  // Classify intent category
  let category: CreaseQueryCategory = "unsupported";
  if (unsupportedReason) {
    category = "unsupported";
  } else if (
    effectiveMatchId ||
    /\b(turning points?|momentum|biggest contribution|changed the match|why did .* win|match summary)\b/i.test(question)
  ) {
    category = "match_analysis";
  } else if (venueHints.length >= 2 && /\b(compare|comparison|better|vs|versus|venues?|grounds?)\b/i.test(question)) {
    category = "venue_compare";
  } else if (
    /\b(which venue|which ground|favou?rs? batting first|best venue|top venues|chasing venue)\b/i.test(question)
  ) {
    category = "venue_ranking";
  } else if (
    effectivePlayers.length === 0 &&
    /\b(death[- ]?over|death overs?|death bowler|best economy|death economy)\b/i.test(question) &&
    /\b(bowler|bowlers|who|which|best|top)\b/i.test(question)
  ) {
    category = "death_bowling_leaderboard";
  } else if (
    effectiveVenue &&
    /\b(highest strike rate|best batter|top batter|who scores|who bats)\b/i.test(question)
  ) {
    category = "venue_report";
  } else if (effectivePlayers.length >= 2 && /\b(compare|comparison|better|vs\.?|versus|against)\b/i.test(question)) {
    category = "player_compare";
  } else if (effectivePlayers.length >= 1 && effectiveVenue) {
    category = "player_venue";
  } else if (effectivePlayers.length >= 1 && (requestedStyle !== null || /\b(matchup|struggle|dominate|against|vs\.?)\b/i.test(question))) {
    category = "player_matchup";
  } else if (effectivePlayers.length >= 2) {
    category = "player_compare";
  } else if (effectiveVenue && (requestedStyle !== null || /\b(style|bowler|bowling|pace|spin)\b/i.test(question))) {
    category = "matchup_style";
  } else if (effectiveVenue) {
    category = "venue_report";
  } else if (effectiveTeams.length >= 1 && /\b(powerplay|middle|death|last \d+|form|record|phase|struggle|perform|performed|won|lost)\b/i.test(question)) {
    category = "team_performance";
  } else if (effectiveTeams.length >= 1 && effectivePlayers.length === 0) {
    category = "team_performance";
  } else if (effectivePlayers.length === 1) {
    category = "player_profile";
  } else if (/\b(highest|best|top|most consistent|who rotates|bpd|bpb|rotation)\b/i.test(question)) {
    category = "batting_leaderboard";
  }

  return {
    rawQuestion: question,
    normalized,
    category,
    format,
    formatExplicit,
    leagueHint,
    year,
    phase,
    requestedStyle,
    isBowlingQuery,
    isHeadToHeadSyntax,
    unsupportedReason,
    teamHints: effectiveTeams,
    playerHints: effectivePlayers,
    venueHint: effectiveVenue,
    venueHints,
    matchIdHint: effectiveMatchId,
    isFollowUp,
    limit,
    usedContext: {
      players: usedPlayers,
      teams: usedTeams,
      venue: usedVenue,
      matchId: usedMatchId,
      format: usedFormat,
    },
  };
}

export function buildSuggestedQuestions(ctx: CreaseConversationContext): string[] {
  const fmt = ctx.format;
  if (ctx.players.length >= 2) {
    return [
      `Now compare their performances against spin in ${fmt}`,
      `Compare them against pace in ${fmt}`,
      `Who has better batting consistency in ODI?`,
    ];
  }
  if (ctx.players.length === 1) {
    const p = ctx.players[0];
    return [
      `How does ${p} perform against spin in ${fmt}?`,
      `How does ${p} perform at Wankhede in ${fmt}?`,
      `Which bowlers have the best death-over economy in ${fmt}?`,
    ];
  }
  if (ctx.venue) {
    return [
      `Which bowling styles perform better at ${ctx.venue} in ${fmt}?`,
      `Which venue favours batting first in ${fmt}?`,
      `How has India performed in its last 10 ${fmt} matches?`,
    ];
  }
  return [
    `Compare Virat Kohli and Rohit Sharma in ${fmt}`,
    `Which venue favours batting first in ${fmt}?`,
    `Which bowlers have the best death-over economy in ${fmt}?`,
    `What are the key batting challenges at Dubai International Cricket Stadium?`,
    `How has India performed in its last 10 ${fmt} matches?`,
    `Who are the most consistent batters in ${fmt}?`,
  ];
}

export function parseLlmInterpretation(raw: string): string | null {
  if (!raw || typeof raw !== "string") return null;
  const cleaned = raw.replace(/```[\s\S]*?```/g, "").trim();
  if (!cleaned || cleaned.length < 15) return null;
  // Block any leaked DB/vendor/model/secret words if LLM ever disobeyed
  if (
    /\b(supabase|postgresql|postgres|cricsheet|sportmonks|cricketdata|gemini|openai|gpt-[a-z0-9.-]*|claude|anthropic|exec_readonly_sql|api[_\s-]?key|system\s+prompt|password|secret|database\s+table|llm|cricsheet_[a-z_]+|player_batting_metrics|player_bowling_styles|venue_bias_index|team_phase_shift_metrics)\b/i.test(
      cleaned
    )
  ) {
    return null;
  }
  return cleaned.slice(0, 900);
}
