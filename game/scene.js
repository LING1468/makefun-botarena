// BotArena screens as SVG strings. index.html puts the current
// screen into the page and wires the HTML controls around it;
// the entry screenshots are rendered from these same builders,
// so they show the app exactly as a developer sees it. Seed and
// duel-log hash are printed on the duel and replay screens, as
// the brief requires them readable there.

import { BOTS, botById, leaderboard, compareVersions, START_CAPACITY } from "./engine.js";

export const VIEW_W = 960;
export const VIEW_H = 600;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

function frame(title, subtitle, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}"
    width="${VIEW_W}" height="${VIEW_H}" font-family="Verdana, sans-serif">
  <rect width="${VIEW_W}" height="${VIEW_H}" fill="#10131c"/>
  <rect width="${VIEW_W}" height="74" fill="#171c2b"/>
  <text x="28" y="40" font-size="27" font-weight="bold" fill="#f1f3f5">🤖 BotArena</text>
  <text x="932" y="40" text-anchor="end" font-size="21" font-weight="bold" fill="#74c0fc">${esc(title)}</text>
  <text x="932" y="63" text-anchor="end" font-size="13" fill="#868e96">${esc(subtitle)}</text>
  ${body}
</svg>`;
}

function botCard(x, bot, seat, capacity, score, bid, isWinner, dim) {
  const capBar = Math.max(0, capacity) / START_CAPACITY * 300;
  return `<g transform="translate(${x} 104)" opacity="${dim ? 0.55 : 1}">
    <rect width="400" height="196" rx="16" fill="#1c2233"
      stroke="${isWinner ? "#ffd43b" : bot.color}" stroke-width="${isWinner ? 4 : 2}"/>
    <circle cx="46" cy="46" r="26" fill="${bot.color}"/>
    <text x="46" y="56" text-anchor="middle" font-size="26">🤖</text>
    <text x="86" y="44" font-size="25" font-weight="bold" fill="#f1f3f5">${esc(bot.name)}</text>
    <text x="86" y="68" font-size="13" fill="#868e96">seat ${seat} · ${esc(bot.blurb.slice(0, 42))}</text>
    <text x="24" y="112" font-size="15" fill="#ced4da">capacity</text>
    <rect x="24" y="122" width="300" height="16" rx="8" fill="#2b3248"/>
    <rect x="24" y="122" width="${capBar}" height="16" rx="8" fill="${bot.color}"/>
    <text x="336" y="136" font-size="16" fill="#f1f3f5">${capacity} / ${START_CAPACITY}</text>
    <text x="24" y="172" font-size="17" fill="#ced4da">score
      <tspan font-size="26" font-weight="bold" fill="#ffe066">${score}</tspan></text>
    <text x="376" y="172" text-anchor="end" font-size="17" fill="#ced4da">bid
      <tspan font-size="26" font-weight="bold" fill="${bid === null ? "#868e96" : "#69db7c"}">
      ${bid === null ? "pass" : bid}</tspan></text>
    ${isWinner ? `<text x="376" y="34" text-anchor="end" font-size="17" fill="#ffd43b">★ wins order</text>` : ""}
  </g>`;
}

// Live duel and replay share this screen; replay adds the reason
// line for the order on show. cursor = {leg, round} already played.
export function duelScreen(duel, cursor, mode) {
  const { leg, round } = cursor;
  const rounds = duel.legs[leg];
  const current = rounds[Math.min(round, rounds.length - 1)];
  const seatBots = leg === 0
    ? [botById(duel.bots[0]), botById(duel.bots[1])]
    : [botById(duel.bots[1]), botById(duel.bots[0])];
  const order = current.order;
  const history = rounds.slice(0, round + 1).slice(-8).map((r, i) => {
    const w = r.winner === null ? "—" : seatBots[r.winner].name;
    return `<text x="28" y="${442 + i * 16}" font-size="13" fill="#aeb6c6">
      #${r.round + 1} size ${r.order.size} ceiling ${r.order.ceiling} ·
      bids ${r.bids[0] ?? "pass"} / ${r.bids[1] ?? "pass"} · ${esc(w)}${r.earned ? ` +${r.earned}` : ""}
    </text>`;
  }).join("");
  const totals = duel.totals;
  const done = leg === 1 && round >= rounds.length - 1;
  const verdict = done
    ? duel.winner === null
      ? `Draw ${totals[0]} – ${totals[1]}`
      : `${botById(duel.bots[duel.winner]).name} wins ${totals[duel.winner]} – ${totals[1 - duel.winner]}`
    : `leg ${leg + 1} of 2 · order ${round + 1} of 30`;
  const body = `
  ${botCard(28, seatBots[0], "A", current.capacity[0], current.score[0],
      current.bids[0], current.winner === 0, false)}
  ${botCard(532, seatBots[1], "B", current.capacity[1], current.score[1],
      current.bids[1], current.winner === 1, false)}
  <g transform="translate(330 316)">
    <rect width="300" height="104" rx="16" fill="#232a3f" stroke="#3b4560"/>
    <text x="150" y="34" text-anchor="middle" font-size="16" fill="#868e96">
      delivery order #${order.index + 1}</text>
    <text x="150" y="66" text-anchor="middle" font-size="24" font-weight="bold" fill="#f1f3f5">
      ${order.size} units · ceiling ${order.ceiling}</text>
    <text x="150" y="90" text-anchor="middle" font-size="14" fill="#aeb6c6">
      cost ${order.cost} · lowest valid bid wins</text>
  </g>
  <text x="480" y="448" text-anchor="middle" font-size="17" fill="#ffe066">${esc(current.reason)}</text>
  ${history}
  <text x="932" y="452" text-anchor="end" font-size="15" fill="#ced4da">${esc(verdict)}</text>
  <text x="932" y="478" text-anchor="end" font-size="15" fill="#74c0fc">seed ${duel.seed}</text>
  <text x="932" y="502" text-anchor="end" font-size="15" fill="#74c0fc">log hash ${duel.hash}</text>
  <text x="932" y="528" text-anchor="end" font-size="13" fill="#868e96">
    totals ${botById(duel.bots[0]).name} ${totals[0]} · ${botById(duel.bots[1]).name} ${totals[1]}</text>
  <text x="28" y="580" font-size="13" fill="#5c6577">
    ${mode === "replay"
      ? "Replay: step through every order; the reason line says why it was won or lost."
      : "Live duel: play, pause, or step order by order. Same seed, same duel, every time."}
  </text>`;
  return frame(mode === "replay" ? "Replay" : "Live duel",
    `${seatBots[0].name} vs ${seatBots[1].name}`, body);
}

export function leaderboardScreen(seedBase = 1000) {
  const rows = leaderboard(seedBase);
  const body = rows.map((r, i) => `
  <g transform="translate(70 ${112 + i * 58})">
    <rect width="820" height="48" rx="12" fill="${i === 0 ? "#2b2a1a" : "#1c2233"}"
      stroke="${i === 0 ? "#ffd43b" : "#2b3248"}"/>
    <text x="26" y="32" font-size="21" font-weight="bold" fill="#f1f3f5">${i + 1}</text>
    <circle cx="76" cy="24" r="14" fill="${r.bot.color}"/>
    <text x="104" y="32" font-size="20" font-weight="bold" fill="#f1f3f5">${esc(r.bot.name)}</text>
    <text x="330" y="32" font-size="16" fill="#ced4da">P ${r.played} · W ${r.wins} · D ${r.draws} · L ${r.losses}</text>
    <text x="600" y="32" font-size="16" fill="#ced4da">avg score ${r.avg.toFixed(1)}</text>
    <text x="790" y="34" text-anchor="end" font-size="23" font-weight="bold" fill="#ffe066">${r.points} pts</text>
  </g>`).join("");
  return frame("Leaderboard",
    "round-robin, every pair in both seat orders · 3 pts a win, 1 a draw",
    body + `<text x="70" y="566" font-size="13" fill="#5c6577">
      ${BOTS.length} built-in bots, ${rows[0].played} duels each, seeds from ${seedBase}.
      Deterministic: rerun it and the table does not move.</text>`);
}

export function compareScreen(seed = 4242) {
  const x = botById("taktik"), y = botById("taktik2");
  const opponents = [botById("sprint"), botById("marge"), botById("hai")];
  const results = compareVersions(seed, x, y, opponents);
  const totalDiff = results.reduce((sum, r) => sum + r.diff, 0);
  const body = results.map((r, i) => `
  <g transform="translate(60 ${120 + i * 128})">
    <rect width="840" height="112" rx="14" fill="#1c2233" stroke="#2b3248"/>
    <circle cx="40" cy="38" r="15" fill="${r.opponent.color}"/>
    <text x="68" y="46" font-size="21" font-weight="bold" fill="#f1f3f5">
      vs ${esc(r.opponent.name)}</text>
    <text x="812" y="46" text-anchor="end" font-size="14" fill="#868e96">seed ${r.seed}</text>
    <text x="28" y="82" font-size="17" fill="#ced4da">
      Taktik ${r.xScore}–${r.xAgainst} · Taktik v2 ${r.yScore}–${r.yAgainst} ·
      <tspan font-weight="bold" fill="${r.diff >= 0 ? "#69db7c" : "#ff8787"}">
      v2 ${r.diff >= 0 ? "+" : ""}${r.diff} net</tspan></text>
    <text x="28" y="104" font-size="13" fill="#868e96">
      ${r.changed.length} orders changed winner${r.changed.length
        ? ": " + r.changed.slice(0, 8).map((c) => `L${c.leg}#${c.round}`).join(", ")
          + (r.changed.length > 8 ? "…" : "")
        : ""}</text>
  </g>`).join("");
  return frame("Version comparison",
    `Taktik vs Taktik v2, same opponents, same seeds · v2 ${totalDiff >= 0 ? "+" : ""}${totalDiff} overall`,
    body + `<text x="60" y="540" font-size="13" fill="#5c6577">
      Identical tasks for both versions, so every point of difference is the tuning,
      not the draw. Changed orders are listed for inspection in the replay.</text>`);
}

export function developerScreen() {
  const lines = [
    ["A bot is one JavaScript function. It receives the visible", "#ced4da"],
    ["state and returns an integer bid, or null to pass:", "#ced4da"],
    ["", ""],
    ["  bid({ order, capacity, opponentCapacity,", "#a5d8ff"],
    ["        score, opponentScore, round,", "#a5d8ff"],
    ["        roundsLeft, leg, seat, seed })", "#a5d8ff"],
    ["", ""],
    ["  order = { index, size, ceiling, cost }", "#ffe066"],
    ["  valid: cost < bid <= ceiling, capacity >= size", "#ffe066"],
    ["", ""],
    ["Add yours to BOTS in game/engine.js with an id, a name,", "#ced4da"],
    ["a colour and a one-line blurb. It joins the leaderboard,", "#ced4da"],
    ["the duel picker and the version comparison automatically.", "#ced4da"],
    ["Keep it deterministic: seed any randomness from the state,", "#ced4da"],
    ["like Zufall-fix does, or your replays will not replay.", "#ced4da"],
  ];
  const body = `
  <rect x="60" y="104" width="560" height="420" rx="16" fill="#0b0e16" stroke="#2b3248"/>
  ${lines.map(([text, color], i) =>
    `<text x="88" y="${140 + i * 27}" font-size="16" font-family="monospace" fill="${color}">${esc(text)}</text>`).join("")}
  <g transform="translate(652 104)">
    <rect width="248" height="420" rx="16" fill="#1c2233" stroke="#2b3248"/>
    <text x="24" y="42" font-size="19" font-weight="bold" fill="#f1f3f5">Duel logs</text>
    <text x="24" y="76" font-size="14" fill="#ced4da">Export the full log of</text>
    <text x="24" y="98" font-size="14" fill="#ced4da">the current duel as JSON,</text>
    <text x="24" y="120" font-size="14" fill="#ced4da">or import one to replay</text>
    <text x="24" y="142" font-size="14" fill="#ced4da">it order by order.</text>
    <text x="24" y="186" font-size="14" fill="#868e96">The log carries the seed,</text>
    <text x="24" y="208" font-size="14" fill="#868e96">both bots, all 60 rounds</text>
    <text x="24" y="230" font-size="14" fill="#868e96">and its hash, so a shared</text>
    <text x="24" y="252" font-size="14" fill="#868e96">loss can be checked, not</text>
    <text x="24" y="274" font-size="14" fill="#868e96">just believed.</text>
    <text x="24" y="330" font-size="15" fill="#74c0fc">Use the Export / Import</text>
    <text x="24" y="354" font-size="15" fill="#74c0fc">buttons below the arena.</text>
  </g>`;
  return frame("Developer", "the bot interface, and duel-log export / import", body);
}
