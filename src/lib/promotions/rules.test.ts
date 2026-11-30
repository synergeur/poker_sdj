import assert from "node:assert/strict";
import test from "node:test";

import {
  bestHandCarry,
  bestHandPrize,
  callsWaiting,
  cumulativePrize,
  dayIsClosed,
  winningHands,
  eachDay,
  monthBounds,
  pricePromotion,
  promotionInsights,
  promotionStats,
  requirementFor,
  unpaidHands,
  type PromotionEntryInput,
  type PromotionRecord,
} from "./rules.ts";

function promo(overrides: Partial<PromotionRecord> = {}): PromotionRecord {
  return {
    id: "a",
    name: "December",
    kind: "cumulative",
    startsOn: "2026-12-01",
    endsOn: "2026-12-31",
    climbMode: "steady",
    startAmount: 100,
    climbAmount: 50,
    carryOver: false,
    requirements: [{ id: "req-a", label: "Straight flush", payout: null, appliesOn: null, position: 0 }],
    ...overrides,
  };
}

function entry(overrides: Partial<PromotionEntryInput> = {}): PromotionEntryInput {
  return {
    id: "line",
    promotionId: "a",
    date: "2026-12-01",
    time: "19:30",
    requirementId: "req-a",
    won: false,
    comment: "",
    playerName: "",
    playerPhone: "",
    tableLabel: "",
    seat: "",
    hand: "",
    handRank: null,
    handHigh: null,
    handLow: null,
    settle: null,
    paidOn: null,
    createdAt: "2026-12-01T19:30:00.000Z",
    ...overrides,
  };
}

test("a month promotion climbs by X each missed day and resets after a win", () => {
  const promotion = promo();
  const entries = [
    entry({ id: "1", date: "2026-12-01", won: false }),
    entry({ id: "2", date: "2026-12-03", won: true }),
  ];
  assert.equal(cumulativePrize(promotion, entries, "2026-12-01"), 100);
  assert.equal(cumulativePrize(promotion, entries, "2026-12-02"), 150);
  assert.equal(cumulativePrize(promotion, entries, "2026-12-03"), 200);
  assert.equal(cumulativePrize(promotion, entries, "2026-12-04"), 100);
});

test("a missed day with no log still climbs, and only inside this promotion", () => {
  const december = promo();
  const november = promo({
    id: "b",
    name: "November",
    startsOn: "2026-11-01",
    endsOn: "2026-11-30",
    startAmount: 20,
    climbAmount: 10,
    requirements: [{ id: "req-b", label: "Quads", payout: null, appliesOn: null, position: 0 }],
  });
  const entries = [
    entry({ id: "nov", promotionId: "b", requirementId: "req-b", date: "2026-11-02", won: true }),
    entry({ id: "dec", date: "2026-12-02", won: false }),
  ];
  assert.equal(cumulativePrize(december, entries, "2026-12-03"), 200);
  assert.equal(cumulativePrize(november, entries, "2026-11-03"), 20);
  assert.equal(promotionStats(december, entries, "2026-12-03").kind === "cumulative" && promotionStats(december, entries, "2026-12-03").totalPaid, 0);
});

test("a daily requirement changes with the date while the prize still climbs", () => {
  const promotion = promo({
    climbMode: "daily",
    requirements: [
      { id: "d1", label: "Straight flush", payout: null, appliesOn: "2026-12-01", position: 0 },
      { id: "d2", label: "Quads", payout: null, appliesOn: "2026-12-02", position: 1 },
    ],
    endsOn: "2026-12-02",
  });
  assert.equal(requirementFor(promotion, "2026-12-01")?.label, "Straight flush");
  assert.equal(requirementFor(promotion, "2026-12-02")?.label, "Quads");
  assert.equal(cumulativePrize(promotion, [], "2026-12-02"), 150);
});

test("an instant payout stays on its own requirement and its own promotion", () => {
  const promotion = promo({
    id: "instant",
    kind: "instant",
    climbMode: null,
    startAmount: null,
    climbAmount: null,
    requirements: [
      { id: "sf", label: "Straight flush", payout: 300, appliesOn: null, position: 0 },
      { id: "rf", label: "Royal flush", payout: 1000, appliesOn: null, position: 1 },
    ],
  });
  const other = promo({ id: "other" });
  const entries = [
    entry({ id: "hit", promotionId: "instant", requirementId: "sf", won: true }),
    entry({ id: "noise", promotionId: "other", requirementId: "req-a", won: true, date: "2026-12-01" }),
  ];
  const priced = pricePromotion(promotion, entries);
  assert.equal(priced.length, 1);
  assert.equal(priced[0]?.amount, 300);
  assert.equal(priced[0]?.requirement, "Straight flush");
  const stats = promotionStats(promotion, entries, "2026-12-01");
  assert.equal(stats.kind === "instant" && stats.totalPaid, 300);
  assert.equal(stats.kind === "instant" && stats.hits, 1);
  assert.equal(pricePromotion(other, entries)[0]?.amount, 100);
});

test("insights follow one promotion and chart the prize through today", () => {
  const promotion = promo();
  const entries = [entry({ id: "1", date: "2026-12-01", won: false }), entry({ id: "2", date: "2026-12-03", won: true })];
  const insights = promotionInsights(promotion, entries, "2026-12-04");
  assert.equal(insights.wins, 1);
  assert.equal(insights.highest?.amount, 200);
  assert.equal(insights.last?.date, "2026-12-03");
  assert.deepEqual(
    insights.trend.map((point) => point.amount),
    [100, 150, 200, 100],
  );
  assert.equal(insights.favorite?.label, "Straight flush");
});

test("a best hand paid tonight is closed, and a player who left stays on the call list", () => {
  const promotion = promo({
    id: "hand",
    kind: "besthand",
    climbMode: null,
    startAmount: null,
    climbAmount: null,
    requirements: [{ id: "prize", label: "Best hand", payout: 100, appliesOn: null, position: 0 }],
  });
  const entries = [
    entry({
      id: "night",
      promotionId: "hand",
      requirementId: "prize",
      date: "2026-12-01",
      won: true,
      playerName: "Luc",
      playerPhone: "",
      hand: "Flush",
      settle: "tonight",
      paidOn: "2026-12-01",
    }),
    entry({
      id: "left",
      promotionId: "hand",
      requirementId: "prize",
      date: "2026-12-02",
      won: false,
      playerName: "Marie",
      playerPhone: "5145550101",
      hand: "Quads",
      settle: "call",
      paidOn: null,
    }),
    entry({
      id: "tie",
      promotionId: "hand",
      requirementId: "prize",
      date: "2026-12-02",
      time: "23:50",
      won: false,
      playerName: "Lucie",
      playerPhone: "5145550199",
      hand: "Quads",
      settle: "call",
      paidOn: null,
    }),
  ];
  const stats = promotionStats(promotion, entries, "2026-12-02");
  assert.equal(stats.kind, "besthand");
  if (stats.kind !== "besthand") return;
  assert.equal(stats.toCall, 2);
  assert.equal(stats.called, 0);
  assert.equal(stats.paidTonight, 1);
  assert.equal(stats.totalPaid, 100);
  assert.equal(stats.lastPlayer, "Lucie");
  const insights = promotionInsights(promotion, entries, "2026-12-02");
  assert.equal(insights.totalPaid, 100);
  assert.deepEqual(callsWaiting(entries).map((item) => item.playerName), ["Marie", "Lucie"]);
  assert.deepEqual(
    insights.trend.map((point) => point.amount),
    [100, 100],
  );
});

test("a night without four of a kind carries the prize, and unpaid calls stay listed", () => {
  const promotion = promo({
    id: "hand",
    kind: "besthand",
    climbMode: null,
    startAmount: null,
    climbAmount: 50,
    carryOver: true,
    startsOn: "2026-12-01",
    endsOn: "2026-12-03",
    requirements: [{ id: "prize", label: "Best hand", payout: 100, appliesOn: null, position: 0 }],
  });
  const entries = [
    entry({ id: "flush", promotionId: "hand", date: "2026-12-01", handRank: 6, handHigh: 14, playerName: "Luc" }),
    entry({ id: "quads", promotionId: "hand", date: "2026-12-02", handRank: 8, handHigh: 14, playerName: "Marie", playerPhone: "5145550101", settle: "call" }),
    entry({ id: "called", promotionId: "hand", date: "2026-12-02", time: "23:10", handRank: 8, handHigh: 13, playerName: "Marc", playerPhone: "5145550102", settle: "called" }),
  ];
  const days = [
    { promotionId: "hand", date: "2026-12-01", closed: true },
    { promotionId: "hand", date: "2026-12-02", closed: true },
  ];
  assert.equal(bestHandPrize(promotion, entries, days, "2026-12-02", "2026-12-02"), 200);
  const priced = pricePromotion(promotion, entries, { days, asOf: "2026-12-02" });
  assert.equal(priced.find((item) => item.id === "flush")?.amount, 0);
  assert.equal(priced.find((item) => item.id === "quads")?.amount, 200);
  assert.equal(priced.find((item) => item.id === "called")?.amount, 0);
  assert.deepEqual(
    unpaidHands(entries).map((item) => item.playerName),
    ["Marie", "Marc"],
  );
});

test("each closed night without four of a kind adds the prize again", () => {
  const promotion = promo({
    id: "hand",
    kind: "besthand",
    climbMode: null,
    startAmount: null,
    climbAmount: 50,
    carryOver: true,
    startsOn: "2026-12-01",
    endsOn: "2026-12-06",
    requirements: [{ id: "prize", label: "Best hand", payout: 100, appliesOn: null, position: 0 }],
  });
  const entries = [
    entry({ id: "flush", promotionId: "hand", date: "2026-12-01", handRank: 6, handHigh: 14 }),
    entry({ id: "quads", promotionId: "hand", date: "2026-12-04", handRank: 8, handHigh: 14, playerName: "Marie", won: true, settle: "tonight", paidOn: "2026-12-04" }),
  ];
  const days = [1, 2, 3, 4].map((day) => ({ promotionId: "hand", date: `2026-12-0${day}`, closed: true }));
  assert.equal(bestHandPrize(promotion, entries, days, "2026-12-01", "2026-12-04"), 100);
  assert.equal(bestHandPrize(promotion, entries, days, "2026-12-02", "2026-12-04"), 200);
  assert.equal(bestHandPrize(promotion, entries, days, "2026-12-04", "2026-12-04"), 400);
  const beforeWin = bestHandCarry(promotion, entries, days, "2026-12-04");
  assert.equal(beforeWin.nights, 3);
  assert.equal(beforeWin.prize, 400);
  assert.equal(beforeWin.resetOn, null);
  assert.equal(bestHandPrize(promotion, entries, days, "2026-12-05", "2026-12-05"), 100);
  const afterWin = bestHandCarry(promotion, entries, days, "2026-12-05");
  assert.equal(afterWin.nights, 0);
  assert.equal(afterWin.resetOn, "2026-12-04");
  assert.equal(pricePromotion(promotion, entries, { days, asOf: "2026-12-05" }).find((item) => item.id === "quads")?.amount, 400);
  assert.equal(promotionInsights(promotion, entries, "2026-12-05", days).totalPaid, 400);
});

test("an open night does not add to the carry and does not reset it", () => {
  const promotion = promo({
    id: "hand",
    kind: "besthand",
    climbMode: null,
    startAmount: null,
    climbAmount: 50,
    carryOver: true,
    startsOn: "2026-12-01",
    endsOn: "2026-12-04",
    requirements: [{ id: "prize", label: "Best hand", payout: 100, appliesOn: null, position: 0 }],
  });
  const days = [
    { promotionId: "hand", date: "2026-12-01", closed: true },
    { promotionId: "hand", date: "2026-12-03", closed: true },
  ];
  assert.equal(bestHandPrize(promotion, [], days, "2026-12-04", "2026-12-04"), 300);
  assert.equal(bestHandCarry(promotion, [], days, "2026-12-04").nights, 2);
});

test("a best hand without carry keeps the same prize", () => {
  const promotion = promo({
    id: "hand",
    kind: "besthand",
    climbMode: null,
    startAmount: null,
    climbAmount: null,
    carryOver: false,
    startsOn: "2026-12-01",
    endsOn: "2026-12-02",
    requirements: [{ id: "prize", label: "Best hand", payout: 300, appliesOn: null, position: 0 }],
  });
  const days = [{ promotionId: "hand", date: "2026-12-01", closed: true }];
  assert.equal(bestHandPrize(promotion, [], days, "2026-12-01", "2026-12-02"), 300);
  assert.equal(bestHandPrize(promotion, [], days, "2026-12-02", "2026-12-02"), 300);
});

test("the highest hand of the day wins, and an identical hand is shared", () => {
  const hands = [
    entry({ id: "flush", handRank: 6, handHigh: 14 }),
    entry({ id: "aces", handRank: 8, handHigh: 14, playerName: "Luc" }),
    entry({ id: "kings", handRank: 8, handHigh: 13, playerName: "Marc" }),
    entry({ id: "tie", handRank: 8, handHigh: 14, playerName: "Marie" }),
  ];
  assert.deepEqual(
    winningHands(hands).map((hand) => hand.id),
    ["aces", "tie"],
  );
  assert.equal(dayIsClosed([], hands, "a", "2026-12-01"), false);
  assert.equal(dayIsClosed([{ promotionId: "a", date: "2026-12-01", closed: true }], hands, "a", "2026-12-01"), true);
  assert.equal(dayIsClosed([], [entry({ settle: "call" })], "a", "2026-12-01"), true);
  assert.equal(dayIsClosed([{ promotionId: "a", date: "2026-12-01", closed: false }], [entry({ settle: "call" })], "a", "2026-12-01"), false);
});

test("the default promotion dates are the current month", () => {
  assert.deepEqual(monthBounds("2026-11-27"), { start: "2026-11-01", end: "2026-11-30" });
  assert.equal(eachDay("2026-12-01", "2026-12-03").join(","), "2026-12-01,2026-12-02,2026-12-03");
});
