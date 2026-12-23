// BotArena engine: sealed-bid delivery duels, fully deterministic.
// Revision note: ceilings first ignored order size, so a 1-unit
// order could pay 28 and Marge farmed absurd scores. Ceilings
// now scale with size, and Taktik v2 was retuned around margin
// per capacity unit after the first comparison showed it losing.
// A duel is 30 delivery orders. Each order needs 1-5 capacity
// units and pays at most its ceiling (8-28 points). Each bot
// starts with 24 capacity. On every order both bots see the size,
// the ceiling and their own remaining capacity, then submit one
// hidden integer bid or pass. A bid is valid only above the bot's
// cost (3 points per unit), at or below the ceiling, and only
// with enough capacity left. The lowest valid bid wins; equal
// bids go to the fixed seat priority (seat A). The winner spends
// the capacity and earns its bid minus its cost. The whole order
// sequence is then played again with the seats swapped, and the
// higher total score wins the duel; equal totals draw.
//
// Everything is a pure function of the seed and the two bots:
// same seed, same bots, byte-identical duel log and hash.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

// Small fast seeded generator (mulberry32): identical streams on
// every machine, which the replay screen depends on.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashLog(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

// The 30 orders for a seed. Ceilings are drawn so most orders can
// profit somebody: at least cost+2, at most 28, never below 8.
export function ordersForSeed(seed) {
  const rand = rng(seed * 2654435761 >>> 0);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rand() * 5);
    const cost = size * COST_PER_UNIT;
    // Ceilings scale with size: a 1-unit order rarely pays 28,
    // a 5-unit order often can. Margin stays contestable.
    const headroom = 3 + size * 3;
    const ceiling = Math.min(28, Math.max(8, cost + 2 + Math.floor(rand() * headroom)));
    orders.push({ index: i, size, ceiling, cost });
  }
  return orders;
}

// A bot is a function of the visible state:
//   { order, capacity, opponentCapacity, score, opponentScore,
//     round, roundsLeft, leg, seat, seed }
// returning an integer bid, or null/0 to pass.
export const BOTS = [
  {
    id: "sprint", name: "Sprint", color: "#e63b2e",
    blurb: "Bids a whisker over cost to win volume early.",
    bid({ order, capacity }) {
      if (capacity < order.size) return null;
      return order.cost + 1;
    },
  },
  {
    id: "marge", name: "Marge", color: "#f2a007",
    blurb: "Only plays for margin: bids near the ceiling or passes.",
    bid({ order, capacity }) {
      if (capacity < order.size) return null;
      const margin = order.ceiling - order.cost;
      if (margin < 6) return null;
      return order.ceiling - 2;
    },
  },
  {
    id: "taktik", name: "Taktik", color: "#2e7de6",
    blurb: "Adapts to remaining capacity and orders left.",
    bid({ order, capacity, roundsLeft }) {
      if (capacity < order.size) return null;
      const margin = order.ceiling - order.cost;
      // Scarce capacity late in the duel is worth more per unit.
      const scarcity = capacity <= roundsLeft ? 2 : 0;
      if (margin < 3 + scarcity) return null;
      const share = capacity / Math.max(1, roundsLeft);
      const bid = order.cost + Math.max(1, Math.round(margin * (share > 1.2 ? 0.25 : 0.55)));
      return Math.min(order.ceiling, bid);
    },
  },
  {
    id: "taktik2", name: "Taktik v2", color: "#15aabf",
    blurb: "Taktik retuned: margin per capacity unit is king.",
    bid({ order, capacity, roundsLeft, score, opponentScore }) {
      if (capacity < order.size) return null;
      const margin = order.ceiling - order.cost;
      const perUnit = margin / order.size;
      const behind = opponentScore - score;
      // Capacity is the real budget: skip thin orders while
      // there is still time for fat ones, unless behind.
      if (perUnit < 1.6 && roundsLeft > 8 && behind <= 0) return null;
      if (margin < 2) return null;
      // Fat orders are worth bidding up for: earning more per
      // unit beats winning cheap and running dry.
      const frac = perUnit >= 3 ? 0.72 : perUnit >= 2 ? 0.5 : 0.3;
      const bid = order.cost + Math.max(1, Math.round(margin * frac));
      return Math.min(order.ceiling, bid);
    },
  },
  {
    id: "zufall", name: "Zufall-fix", color: "#9775fa",
    blurb: "Seeded pseudo-random bids: chaos, but replayable chaos.",
    bid({ order, capacity, seed, round, leg }) {
      if (capacity < order.size) return null;
      const rand = rng((seed ^ (round * 40503) ^ (leg * 65599)) >>> 0);
      if (rand() < 0.18) return null;
      const span = order.ceiling - order.cost;
      if (span < 1) return null;
      return order.cost + 1 + Math.floor(rand() * span);
    },
  },
  {
    id: "sparer", name: "Sparer", color: "#37b24d",
    blurb: "Hoards capacity for the fat late orders.",
    bid({ order, capacity, roundsLeft }) {
      if (capacity < order.size) return null;
      const margin = order.ceiling - order.cost;
      if (roundsLeft > 10 && margin < 9) return null;
      if (margin < 3) return null;
      return order.cost + Math.max(1, Math.round(margin * 0.35));
    },
  },
  {
    id: "hai", name: "Hai", color: "#e64980",
    blurb: "Shark: undercuts hardest when behind on score.",
    bid({ order, capacity, score, opponentScore }) {
      if (capacity < order.size) return null;
      const margin = order.ceiling - order.cost;
      if (margin < 2) return null;
      const behind = opponentScore > score;
      return order.cost + (behind ? 1 : Math.max(2, Math.round(margin * 0.5)));
    },
  },
];

export function botById(id) {
  return BOTS.find((b) => b.id === id) || BOTS[0];
}

function validBid(bid, order, capacity) {
  return Number.isInteger(bid) && bid > order.cost &&
    bid <= order.ceiling && capacity >= order.size;
}

// Play one leg: bots[0] in seat A (tie priority), bots[1] in B.
function playLeg(seed, orders, bots, leg) {
  const state = bots.map(() => ({ capacity: START_CAPACITY, score: 0, won: 0 }));
  const rounds = [];
  orders.forEach((order, round) => {
    const bids = bots.map((bot, seat) => {
      const raw = bot.bid({
        order,
        capacity: state[seat].capacity,
        opponentCapacity: state[1 - seat].capacity,
        score: state[seat].score,
        opponentScore: state[1 - seat].score,
        round, roundsLeft: ORDERS_PER_DUEL - round,
        leg, seat, seed,
      });
      return validBid(raw, order, state[seat].capacity) ? raw : null;
    });
    let winner = null;
    let reason;
    if (bids[0] === null && bids[1] === null) {
      reason = "both passed or bid invalid: order unfilled";
    } else if (bids[1] === null) {
      winner = 0; reason = `${bots[0].name} alone bid validly`;
    } else if (bids[0] === null) {
      winner = 1; reason = `${bots[1].name} alone bid validly`;
    } else if (bids[0] === bids[1]) {
      winner = 0;
      reason = `equal bids ${bids[0]}: seat A priority to ${bots[0].name}`;
    } else {
      winner = bids[0] < bids[1] ? 0 : 1;
      reason = `${bots[winner].name} undercut ${bids[1 - winner]} with ${bids[winner]}`;
    }
    let earned = 0;
    if (winner !== null) {
      earned = bids[winner] - order.cost;
      state[winner].capacity -= order.size;
      state[winner].score += earned;
      state[winner].won += 1;
    }
    rounds.push({
      round, order, bids, winner, reason, earned,
      capacity: state.map((s) => s.capacity),
      score: state.map((s) => s.score),
    });
  });
  return { rounds, state };
}

// A full duel: the sequence twice, seats swapped for leg two.
// Totals are reported per bot id, in the order [botA, botB] as
// the caller named them, whichever seat they sat in.
export function runDuel(seed, botA, botB) {
  const orders = ordersForSeed(seed);
  const leg1 = playLeg(seed, orders, [botA, botB], 0);
  const leg2 = playLeg(seed, orders, [botB, botA], 1);
  const totals = [
    leg1.state[0].score + leg2.state[1].score,
    leg1.state[1].score + leg2.state[0].score,
  ];
  const log = {
    seed, bots: [botA.id, botB.id], orders,
    legs: [leg1.rounds, leg2.rounds],
    legScores: [
      [leg1.state[0].score, leg1.state[1].score],
      [leg2.state[1].score, leg2.state[0].score],
    ],
    totals,
    winner: totals[0] === totals[1] ? null : totals[0] > totals[1] ? 0 : 1,
  };
  log.hash = hashLog(JSON.stringify({ ...log, hash: undefined }));
  return log;
}

// Round-robin: every pair, both seat orders (the duel already
// swaps seats between legs, so each pairing is played on two
// seeds to give both bots the seat-A priority once per leg set).
export function leaderboard(seedBase = 1000) {
  const table = new Map(BOTS.map((b) => [b.id, {
    bot: b, played: 0, wins: 0, draws: 0, losses: 0,
    points: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  let n = 0;
  for (let i = 0; i < BOTS.length; i++) {
    for (let j = i + 1; j < BOTS.length; j++) {
      for (const swap of [false, true]) {
        const a = swap ? BOTS[j] : BOTS[i];
        const b = swap ? BOTS[i] : BOTS[j];
        const duel = runDuel(seedBase + n * 17, a, b);
        n++;
        const ra = table.get(a.id), rb = table.get(b.id);
        ra.played++; rb.played++;
        ra.scoreFor += duel.totals[0]; ra.scoreAgainst += duel.totals[1];
        rb.scoreFor += duel.totals[1]; rb.scoreAgainst += duel.totals[0];
        if (duel.winner === null) {
          ra.draws++; rb.draws++; ra.points++; rb.points++;
        } else if (duel.winner === 0) {
          ra.wins++; rb.losses++; ra.points += 3;
        } else {
          rb.wins++; ra.losses++; rb.points += 3;
        }
      }
    }
  }
  return [...table.values()]
    .map((r) => ({ ...r, avg: r.played ? r.scoreFor / r.played : 0 }))
    .sort((x, y) => y.points - x.points || y.avg - x.avg);
}

// Version comparison: X and Y against the same three opponents
// on the same seeds. Reports the score difference per opponent
// and every order whose winner changed between the two runs.
export function compareVersions(seed, botX, botY, opponents) {
  return opponents.map((opp, k) => {
    const s = seed + k * 131;
    const dx = runDuel(s, botX, opp);
    const dy = runDuel(s, botY, opp);
    const changed = [];
    for (let leg = 0; leg < 2; leg++) {
      for (let round = 0; round < ORDERS_PER_DUEL; round++) {
        const wx = dx.legs[leg][round].winner;
        const wy = dy.legs[leg][round].winner;
        // Winner seats mean different bots across the two duels
        // only in leg two; normalise to "the version bot won".
        const versionWonX = leg === 0 ? wx === 0 : wx === 1;
        const versionWonY = leg === 0 ? wy === 0 : wy === 1;
        if (versionWonX !== versionWonY) {
          changed.push({ leg: leg + 1, round: round + 1, order: dx.orders[round] });
        }
      }
    }
    return {
      opponent: opp, seed: s,
      xScore: dx.totals[0], xAgainst: dx.totals[1],
      yScore: dy.totals[0], yAgainst: dy.totals[1],
      diff: (dy.totals[0] - dy.totals[1]) - (dx.totals[0] - dx.totals[1]),
      changed,
    };
  });
}
