const API = "https://site.api.espn.com/apis/site/v2/sports/";
const TEAMS = [
  { key: "eagles", name: "Eagles", path: "football/nfl", id: "phi", color: "#2AA7A0", icon: "football" },
  { key: "phillies", name: "Phillies", path: "baseball/mlb", id: "phi", color: "#FF4D5A", icon: "baseball" },
  { key: "sixers", name: "76ers", path: "basketball/nba", id: "phi", color: "#3D9BFF", icon: "basketball" },
  { key: "flyers", name: "Flyers", path: "hockey/nhl", id: "phi", color: "#FF7A2F", icon: "hockey" },
  { key: "union", name: "Union", path: "soccer/usa.1", id: "10739", color: "#E0B23C", icon: "soccer-ball" },
];
const BOARD = "#0B1830", WELL = "#1A2B4D", INK = "#FFFFFF", GRAY = "#FFFFFFB8", RED = "#FF6B6B";
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const LEFT = { maxWidth: "infinity", frameAlign: "leading" };

const get = async (url, name) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error("HTTP " + r.status + " for " + name + ": " + (await r.text()).slice(0, 200));
  return r.json();
};
const scoreOf = c => {
  const s = c?.score;
  const v = s && typeof s === "object" ? s.displayValue ?? s.value : s;
  return v == null ? "" : String(v);
};
// The Phillies, Eagles and the others are all "PHI" in their own league.
const gameOf = event => {
  const comp = event?.competitions?.[0], list = comp?.competitors ?? [];
  const us = list.find(c => c?.team?.abbreviation === "PHI");
  if (!us) return null;
  const them = list.find(c => c !== us), type = (comp.status ?? event.status)?.type ?? {};
  return {
    state: type.state === "in" ? "live" : type.state === "post" ? "final" : "next",
    detail: type.shortDetail ?? "",
    at: Date.parse(event.date) || null,
    opp: them?.team?.shortDisplayName ?? them?.team?.abbreviation ?? "TBD",
    home: us.homeAway === "home",
    us: scoreOf(us), them: scoreOf(them),
    url: event.links?.[0]?.href ?? null,
  };
};
const loadTeam = async (team, now) => {
  const board = await get(API + team.path + "/scoreboard", team.name + " scoreboard");
  if (!Array.isArray(board?.events)) throw new Error("No events for " + team.name);
  const today = board.events.map(gameOf).find(Boolean);
  // A game from the scoreboard counts while it is live, soon, or less than 18 hours old.
  if (today && (today.state === "live" || (today.at && today.at > now - 18 * 3600000))) return today;
  const info = await get(API + team.path + "/teams/" + team.id, team.name + " team");
  const event = info?.team?.nextEvent?.[0], fresh = g => g && (g.state === "live" || (g.at && g.at > now - 18 * 3600000));
  const next = gameOf(event);
  if (fresh(next)) return next;
  if (!event) return null;   // off season
  // ESPN can keep the last game here for days: take the next one from the schedule.
  const schedule = await get(API + team.path + "/teams/" + team.id + "/schedule", team.name + " schedule");
  return (schedule?.events ?? []).map(gameOf).find(g => fresh(g) && g.state !== "final") ?? null;
};

const RANK = { live: 0, final: 2, next: 1, none: 3 };
const games = ctx => TEAMS.map(team => {
  let g = ctx.state.games?.[team.key];
  // A start time that has passed with no new data: the game may be on, so say so and do not call it next.
  if (g && g.state === "next" && g.at && ctx.now >= g.at) g = { ...g, state: "started" };
  return { team, ...(g ?? { state: "none" }) };
}).sort((a, b) => (RANK[a.state] ?? 0) - (RANK[b.state] ?? 0) || (a.at ?? 9e15) - (b.at ?? 9e15));

const fmt = (ctx, at, options) => new Intl.DateTimeFormat(ctx.locale, { ...options, timeZone: ctx.timeZone }).format(new Date(at));
const dayKey = (ctx, at) => fmt(ctx, at, { year: "numeric", month: "numeric", day: "numeric" });
const when = (ctx, at) => {
  if (!at) return "Date TBD";
  const time = fmt(ctx, at, { hour: "numeric", minute: "2-digit" });
  if (dayKey(ctx, at) === dayKey(ctx, ctx.now)) return "Today " + time;
  // A weekday alone is only clear within the week.
  if (at - ctx.now > 6 * 86400000) return fmt(ctx, at, { month: "short", day: "numeric" });
  return fmt(ctx, at, { weekday: "short" }) + " " + time;
};
const scored = g => (g.state === "live" || g.state === "final") && g.us !== "" && g.them !== "";
const score = g => g.us + "–" + g.them;
const versus = g => (g.home ? "vs " : "at ") + g.opp;
const status = (ctx, g) => g.state === "live" ? g.detail || "Live" : g.state === "final" ? "Final" : g.state === "started" ? "Started" : g.state === "next" ? when(ctx, g.at) : "No game listed";
const headline = list => list.some(g => g.state === "live") ? "Live in Philly" : "Philly sports";

const word = (s, font, weight, color, o = {}) => Text(String(s), { font, weight, color, lineLimit: 1, minScale: 0.8, ...o });
const dot = (size = 8) => Circle({ fill: RED, width: size, height: size, label: "Live" });
const refresh = () => Button({ action: "refresh" }, Icon("arrow-clockwise", { label: "Refresh", font: 17, color: GRAY, width: 32, height: 32, frameAlign: "trailing" }));
const linked = (g, node) => g.url ? Link(g.url, node) : node;

// The scoreboard: one game, big.
const board = (ctx, g, h, big) => linked(g, VStack({ spacing: 4, height: h, maxWidth: "infinity", padding: 12, background: WELL, cornerRadius: "concentric" },
  HStack({ spacing: 8, maxWidth: "infinity" }, Icon(g.team.icon, { font: 17, style: "fill", color: g.team.color }), word(g.team.name, 15, "bold", INK, { fixedSize: true }),
    word(g.state === "none" ? "No game" : versus(g), 15, "regular", GRAY, LEFT), g.state === "live" ? dot(10) : null),
  big ? Spacer({ minLength: 0 }) : null,
  word(scored(g) ? score(g) : g.state === "next" ? when(ctx, g.at) : "—", scored(g) ? (big ? 48 : 34) : 28, "bold", INK, { contentTransition: "numericText", accentable: true, ...LEFT }),
  word(g.state === "next" ? "Next game" : status(ctx, g), 15, "semibold", g.state === "live" ? RED : GRAY, LEFT)));

const row = (ctx, h, two) => g => {
  const value = scored(g) ? score(g) : g.state === "next" ? when(ctx, g.at) : g.state === "none" ? "—" : "Started";
  const sub = g.state === "live" ? status(ctx, g) : g.state === "final" ? "Final, " + versus(g) : g.state === "none" ? "No game listed" : versus(g);
  const size = two && h < 52 ? 13 : 15;
  return linked(g, HStack({ spacing: 12, height: h, maxWidth: "infinity" },
    Capsule({ fill: g.team.color, width: 4, height: h - 10 }),
    two ? VStack({ align: "leading", spacing: 6, ...LEFT }, word(g.team.name, size, "semibold", INK), word(sub, size, "regular", GRAY))
      : word(g.team.name, size, "semibold", INK, LEFT),
    g.state === "live" ? dot() : null,
    word(value, size, "semibold", g.state === "live" ? INK : GRAY, { fixedSize: true, monospacedDigit: true, contentTransition: "numericText" })));
};
const list = (ctx, items, h, two) => ZStack({ align: "topTrailing", ...FULL },
  List({ id: "games", spacing: 0 },
    Header({ height: 32, padding: { trailing: 36 } }, word(headline(items), 15, "semibold", INK, LEFT)),
    items.map(row(ctx, h, two))),
  refresh());

widget = {
  layout: 2,
  initialState: { games: {} },
  refreshMinutes: 5,
  leftOut: { small: ["refresh"] },
  async load(ctx) {
    const results = await Promise.all(TEAMS.map(t => loadTeam(t, ctx.now).then(g => ({ g }), e => ({ e }))));
    if (results.every(r => r.e)) throw results[0].e;
    const next = {};
    TEAMS.forEach((t, i) => {
      const r = results[i];
      const value = r.e ? ctx.state.games?.[t.key] : r.g;   // a league that failed keeps its last game
      if (value) next[t.key] = value;
    });
    ctx.state.games = next;
  },
  actions: {
    async refresh(ctx) { await widget.load(ctx); },
  },
  relevantNow(ctx) {
    return games(ctx).some(g => g.state === "live" || (g.state === "next" && g.at - ctx.now < 30 * 60000));
  },
  render(ctx) {
    const items = games(ctx), top = items[0], H = ctx.height - 40, f = ctx.family;
    const root = { containerBackground: { linear: [BOARD, BOARD] }, color: INK, tint: "#7FB2FF", ...FULL, padding: 4 };
    if (f === "small") {
      return VStack({ ...root }, linked(top, VStack({ align: "leading", spacing: 4, ...FULL },
        HStack({ spacing: 6, maxWidth: "infinity" }, Icon(top.team.icon, { font: 17, style: "fill", color: top.team.color }), word(top.team.name, 15, "semibold", INK, LEFT), top.state === "live" ? dot() : null),
        word(top.state === "none" ? "No game" : versus(top), 13, "regular", GRAY, LEFT),
        Spacer({ minLength: 0 }),
        word(scored(top) ? score(top) : top.state === "next" ? fmt(ctx, top.at ?? ctx.now, { hour: "numeric", minute: "2-digit" }) : "—", scored(top) ? 34 : 28, "bold", INK, { accentable: true, contentTransition: "numericText", ...LEFT }),
        word(top.state === "next" && top.at ? (dayKey(ctx, top.at) === dayKey(ctx, ctx.now) ? "Today" : fmt(ctx, top.at, { weekday: "short", month: "short", day: "numeric" })) : status(ctx, top), 13, "semibold", top.state === "live" ? RED : GRAY, LEFT))));
    }
    if (f === "medium") return VStack({ ...root, padding: { horizontal: 4, bottom: 4, top: 0 } }, list(ctx, items, (H + 4 - 32) / 2, true));
    if (f === "large") return VStack({ ...root, spacing: 8, padding: { horizontal: 4, bottom: 4, top: 0 } },
      VStack({ margin: { horizontal: -4 }, maxWidth: "infinity" }, board(ctx, top, 116, false)),
      list(ctx, items, (H + 4 - 116 - 8 - 32) / 5, false));
    if (f === "extraWide") return HStack({ ...root, spacing: 32 }, board(ctx, top, H, true), list(ctx, items, (H - 32) / 5, true));
    return VStack({ ...root, spacing: 12 },
      VStack({ margin: { horizontal: -4, top: -4 }, maxWidth: "infinity" }, board(ctx, top, 194, true)),
      list(ctx, items, (H + 4 - 194 - 12 - 32) / 5, true));
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => {
      const g = games(ctx)[0];
      return VStack({ spacing: 0 }, Icon(g.team.icon, { label: g.team.name, font: 17 }),
        Text(scored(g) ? score(g) : g.state === "next" && g.at ? fmt(ctx, g.at, g.at - ctx.now > 6 * 86400000 ? { month: "numeric", day: "numeric" } : { weekday: "short" }) : "—", { font: 13, weight: "semibold", lineLimit: 1, minScale: 0.6 }));
    },
    rectangular: ctx => {
      const g = games(ctx)[0];
      return VStack({ align: "leading", spacing: 0, ...LEFT },
        Text(g.team.name + (scored(g) ? " " + score(g) : ""), { font: 15, weight: "semibold", lineLimit: 1, minScale: 0.6 }),
        Text(g.state === "none" ? "No game listed" : versus(g), { font: 15, lineLimit: 1 }),
        Text(status(ctx, g), { font: 15, color: "secondary", lineLimit: 1, minScale: 0.6 }));
    },
    inline: ctx => {
      const g = games(ctx)[0];
      return Text(g.team.name + " " + (scored(g) ? score(g) : g.state === "next" ? when(ctx, g.at) : "no game"), { lineLimit: 1 });
    },
  },
};
