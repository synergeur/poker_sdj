export const PROMOTION_SPAN_DAYS = 62;

export type PromotionKind = "instant" | "cumulative" | "besthand";
export type Settle = "tonight" | "call" | "called" | "settled";

export const HAND_RANKS = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1] as const;
export const QUALIFYING_RANK = 8;
export const CARD_RANKS = [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2] as const;
export type ClimbMode = "steady" | "daily";

export type PromotionRequirement = {
  id: string;
  label: string;
  payout: number | null;
  appliesOn: string | null;
  position: number;
};

export type PromotionRecord = {
  id: string;
  name: string;
  kind: PromotionKind;
  startsOn: string;
  endsOn: string;
  climbMode: ClimbMode | null;
  startAmount: number | null;
  climbAmount: number | null;
  carryOver: boolean;
  requirements: PromotionRequirement[];
};

export type PromotionEntryInput = {
  id: string;
  promotionId: string;
  date: string;
  time: string;
  requirementId: string | null;
  won: boolean;
  comment: string;
  playerName: string;
  playerPhone: string;
  tableLabel: string;
  seat: string;
  hand: string;
  handRank: number | null;
  handHigh: number | null;
  handLow: number | null;
  settle: Settle | null;
  paidOn: string | null;
  createdAt: string;
};

export type PromotionDay = {
  promotionId: string;
  date: string;
  closed: boolean;
};

export type PricedPromotionEntry = PromotionEntryInput & {
  amount: number;
  requirement: string;
};

export type InstantStats = {
  kind: "instant";
  totalPaid: number;
  hits: number;
  lastPayout: number | null;
};

export type CumulativeStats = {
  kind: "cumulative";
  current: number | null;
  opening: number;
  climb: number;
  totalPaid: number;
  lastWon: number | null;
  lastWonDate: string | null;
  climbedDays: number;
  todayRequirement: string | null;
};

export type BestHandStats = {
  kind: "besthand";
  prize: number;
  opening: number;
  climb: number;
  toCall: number;
  called: number;
  unpaid: number;
  paidTonight: number;
  paidLater: number;
  totalPaid: number;
  lastPlayer: string | null;
  lastHand: string | null;
  lastDate: string | null;
};

export function monthBounds(today: string) {
  const [year, month] = today.split("-").map(Number);
  const start = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, 1));
  const end = new Date(Date.UTC(year ?? 1970, month ?? 1, 0));
  return { start: isoDate(start), end: isoDate(end) };
}

export function eachDay(start: string, end: string) {
  if (!isIsoDate(start) || !isIsoDate(end) || end < start) return [];
  const days: string[] = [];
  let cursor = start;
  while (cursor <= end && days.length < PROMOTION_SPAN_DAYS) {
    days.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return days;
}

export function requirementFor(promotion: PromotionRecord, date: string) {
  if (promotion.kind === "cumulative" && promotion.climbMode === "daily") {
    return promotion.requirements.find((requirement) => requirement.appliesOn === date) ?? null;
  }
  if (promotion.kind === "cumulative") return promotion.requirements[0] ?? null;
  return null;
}

export function cumulativePrize(promotion: PromotionRecord, entries: readonly PromotionEntryInput[], date: string) {
  const opening = promotion.startAmount ?? 0;
  if (promotion.kind !== "cumulative" || date <= promotion.startsOn) return roundMoney(opening);
  const won = wonDates(promotion, entries);
  let prize = opening;
  let cursor = promotion.startsOn;
  const last = date > promotion.endsOn ? promotion.endsOn : addDays(date, -1);
  while (cursor <= last && cursor <= promotion.endsOn) {
    prize = won.has(cursor) ? opening : roundMoney(prize + (promotion.climbAmount ?? 0));
    cursor = addDays(cursor, 1);
  }
  return roundMoney(prize);
}

export function bestHandOpening(promotion: PromotionRecord) {
  return roundMoney(promotion.requirements[0]?.payout ?? 0);
}

export function bestHandPrize(
  promotion: PromotionRecord,
  entries: readonly PromotionEntryInput[],
  days: readonly PromotionDay[],
  date: string,
  asOf: string,
) {
  const opening = bestHandOpening(promotion);
  if (promotion.kind !== "besthand" || date <= promotion.startsOn) return opening;
  let prize = opening;
  let cursor = promotion.startsOn;
  while (cursor < date && cursor <= promotion.endsOn) {
    const effect = jackpotEffect(promotion.id, entries, days, cursor);
    if (effect === "win") prize = opening;
    else if (effect === "miss" && promotion.carryOver) prize = roundMoney(prize + opening);
    cursor = addDays(cursor, 1);
  }
  return prize;
}

export type BestHandCarry = {
  prize: number;
  opening: number;
  nights: number;
  resetOn: string | null;
};

export function bestHandCarry(
  promotion: PromotionRecord,
  entries: readonly PromotionEntryInput[],
  days: readonly PromotionDay[],
  date: string,
): BestHandCarry {
  const opening = bestHandOpening(promotion);
  const prize = bestHandPrize(promotion, entries, days, date, date);
  let nights = 0;
  let resetOn: string | null = null;
  if (promotion.kind === "besthand" && date > promotion.startsOn) {
    let cursor = addDays(date, -1);
    while (cursor >= promotion.startsOn) {
      const effect = jackpotEffect(promotion.id, entries, days, cursor);
      if (effect === "win") {
        resetOn = cursor;
        break;
      }
      if (effect === "miss") nights += 1;
      cursor = addDays(cursor, -1);
    }
  }
  return { prize, opening, nights, resetOn };
}

export function openQualifierDate(
  promotion: PromotionRecord,
  entries: readonly PromotionEntryInput[],
  days: readonly PromotionDay[],
  asOf: string,
) {
  let cursor = promotion.startsOn;
  let open: string | null = null;
  while (cursor < asOf && cursor <= promotion.endsOn) {
    const logged = entries.some((entry) => entry.promotionId === promotion.id && entry.date === cursor);
    if (logged && jackpotEffect(promotion.id, entries, days, cursor) === "open") open = cursor;
    cursor = addDays(cursor, 1);
  }
  return open;
}

function jackpotEffect(
  promotionId: string,
  entries: readonly PromotionEntryInput[],
  days: readonly PromotionDay[],
  date: string,
): "win" | "miss" | "open" {
  const mine = entries.filter((entry) => entry.promotionId === promotionId && entry.date === date);
  const closed = dayIsClosed(days, entries, promotionId, date);
  const ranked = mine.some((entry) => entry.handRank !== null);
  const quads = mine.some((entry) => (entry.handRank ?? 0) >= QUALIFYING_RANK);
  const legacyWin = !ranked && mine.some((entry) => entry.won || entry.settle !== null);
  if (closed && (quads || legacyWin)) return "win";
  if (closed) return "miss";
  return "open";
}

function bestHandAmount(
  promotion: PromotionRecord,
  entries: readonly PromotionEntryInput[],
  entry: PromotionEntryInput,
  context: PriceContext,
) {
  const asOf = context.asOf ?? promotion.startsOn;
  const days = context.days ?? [];
  if (jackpotEffect(promotion.id, entries, days, entry.date) !== "win") return 0;
  const prize = bestHandPrize(promotion, entries, days, entry.date, asOf);
  const today = entries.filter((item) => item.date === entry.date);
  if (today.some((item) => item.handRank !== null)) {
    const winners = winningHands(today).filter((item) => (item.handRank ?? 0) >= QUALIFYING_RANK);
    return winners.some((item) => item.id === entry.id) ? prize : 0;
  }
  return entry.won || entry.settle ? prize : 0;
}

export function unpaidHands(entries: readonly PromotionEntryInput[]) {
  return entries
    .filter((entry) => entry.settle === "call" || entry.settle === "called")
    .sort((left, right) => left.date.localeCompare(right.date) || left.time.localeCompare(right.time) || left.createdAt.localeCompare(right.createdAt));
}

export type PriceContext = {
  days?: readonly PromotionDay[];
  asOf?: string;
};

export function pricePromotion(
  promotion: PromotionRecord,
  entries: readonly PromotionEntryInput[],
  context: PriceContext = {},
): PricedPromotionEntry[] {
  const mine = entries.filter((entry) => entry.promotionId === promotion.id);
  return mine.map((entry) => {
    if (promotion.kind === "besthand") {
      const requirement = promotion.requirements.find((item) => item.id === entry.requirementId) ?? promotion.requirements[0];
      return {
        ...entry,
        amount: bestHandAmount(promotion, mine, entry, context),
        requirement: requirement?.label ?? "",
      };
    }
    if (promotion.kind === "instant") {
      const requirement = promotion.requirements.find((item) => item.id === entry.requirementId);
      return {
        ...entry,
        amount: roundMoney(requirement?.payout ?? 0),
        requirement: requirement?.label ?? "",
      };
    }
    const requirement = requirementFor(promotion, entry.date);
    return {
      ...entry,
      amount: cumulativePrize(promotion, mine, entry.date),
      requirement: requirement?.label ?? "",
    };
  });
}

export type PromotionPoint = { date: string; amount: number };

export type PromotionInsights = {
  wins: number;
  lines: number;
  loggedDays: number;
  totalPaid: number;
  average: number | null;
  highest: PromotionPoint | null;
  last: PromotionPoint | null;
  favorite: { label: string; count: number } | null;
  trend: PromotionPoint[];
};

export function promotionTrend(
  promotion: PromotionRecord,
  entries: readonly PromotionEntryInput[],
  today: string,
  closedDays: readonly PromotionDay[] = [],
): PromotionPoint[] {
  const end = today < promotion.endsOn ? today : promotion.endsOn;
  if (end < promotion.startsOn) return [];
  const days = eachDay(promotion.startsOn, end);
  if (promotion.kind === "cumulative") {
    return days.map((date) => ({ date, amount: cumulativePrize(promotion, entries, date) }));
  }
  const priced = pricePromotion(promotion, entries, { days: closedDays, asOf: end });
  let running = 0;
  return days.map((date) => {
    const day = priced.filter((entry) => entry.date === date && (promotion.kind === "instant" || entry.won));
    running = roundMoney(running + day.reduce((sum, entry) => sum + entry.amount, 0));
    return { date, amount: running };
  });
}

export function promotionInsights(
  promotion: PromotionRecord,
  entries: readonly PromotionEntryInput[],
  today: string,
  days: readonly PromotionDay[] = [],
): PromotionInsights {
  const priced = pricePromotion(promotion, entries, { days, asOf: today });
  const trend = promotionTrend(promotion, entries, today, days);
  const loggedDays = new Set(priced.map((entry) => entry.date)).size;
  if (promotion.kind === "instant") {
    const ordered = orderPromotionEntries(priced);
    const highest = priced.reduce<PricedPromotionEntry | null>(
      (best, entry) => (!best || entry.amount > best.amount ? entry : best),
      null,
    );
    const totalPaid = roundMoney(priced.reduce((sum, entry) => sum + entry.amount, 0));
    const latest = ordered[0];
    return {
      wins: priced.length,
      lines: priced.length,
      loggedDays,
      totalPaid,
      average: priced.length > 0 ? roundMoney(totalPaid / priced.length) : null,
      highest: highest ? { date: highest.date, amount: highest.amount } : null,
      last: latest ? { date: latest.date, amount: latest.amount } : null,
    favorite: favoriteLabel(priced),
    trend,
  };
}

  if (promotion.kind === "besthand") {
    const paid = priced.filter((entry) => entry.won);
    const ordered = orderPromotionEntries(priced);
    const latest = ordered[0];
    const totalPaid = roundMoney(paid.reduce((sum, entry) => sum + entry.amount, 0));
    const highest = paid.reduce<PricedPromotionEntry | null>((best, entry) => (!best || entry.amount > best.amount ? entry : best), null);
    return {
      wins: paid.length,
      lines: priced.length,
      loggedDays,
      totalPaid,
      average: paid.length > 0 ? roundMoney(totalPaid / paid.length) : null,
      highest: highest ? { date: highest.date, amount: highest.amount } : null,
      last: latest ? { date: latest.date, amount: latest.won ? latest.amount : 0 } : null,
      favorite: null,
      trend,
    };
  }

  const wonDays = new Map<string, { amount: number; requirement: string }>();
  for (const entry of orderPromotionEntries(priced)) {
    if (entry.won && !wonDays.has(entry.date)) wonDays.set(entry.date, { amount: entry.amount, requirement: entry.requirement });
  }
  const peak = trend.reduce<PromotionPoint | null>((best, point) => (!best || point.amount > best.amount ? point : best), null);
  const lastDate = [...wonDays.keys()].sort().at(-1) ?? null;
  const totalPaid = roundMoney([...wonDays.values()].reduce((sum, day) => sum + day.amount, 0));
  return {
    wins: wonDays.size,
    lines: priced.length,
    loggedDays,
    totalPaid,
    average: wonDays.size > 0 ? roundMoney(totalPaid / wonDays.size) : null,
    highest: peak && trend.length > 0 ? peak : null,
    last: lastDate ? { date: lastDate, amount: wonDays.get(lastDate)?.amount ?? 0 } : null,
    favorite: favoriteLabel(wonDays.size > 0 ? [...wonDays.values()].map((day) => ({ requirement: day.requirement })) : priced),
    trend,
  };
}

function favoriteLabel(entries: readonly { requirement: string }[]) {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    if (!entry.requirement) continue;
    counts.set(entry.requirement, (counts.get(entry.requirement) ?? 0) + 1);
  }
  let best: { label: string; count: number } | null = null;
  for (const [label, count] of counts) {
    if (!best || count > best.count) best = { label, count };
  }
  return best;
}

export function orderPromotionEntries<T extends Pick<PromotionEntryInput, "date" | "time" | "createdAt">>(entries: readonly T[]) {
  return [...entries].sort(
    (left, right) =>
      right.date.localeCompare(left.date) || right.time.localeCompare(left.time) || right.createdAt.localeCompare(left.createdAt),
  );
}

export function promotionStats(
  promotion: PromotionRecord,
  entries: readonly PromotionEntryInput[],
  today: string,
  days: readonly PromotionDay[] = [],
): InstantStats | CumulativeStats | BestHandStats {
  const priced = pricePromotion(promotion, entries, { days, asOf: today });
  if (promotion.kind === "besthand") {
    const ordered = orderPromotionEntries(priced);
    const latest = ordered.find((entry) => entry.amount > 0);
    const paid = priced.filter((entry) => entry.won);
    const toCall = priced.filter((entry) => entry.settle === "call").length;
    const called = priced.filter((entry) => entry.settle === "called").length;
    return {
      kind: "besthand",
      prize: bestHandPrize(promotion, entries, days, today < promotion.startsOn ? promotion.startsOn : today > promotion.endsOn ? promotion.endsOn : today, today),
      opening: bestHandOpening(promotion),
      climb: roundMoney(promotion.climbAmount ?? 0),
      toCall,
      called,
      unpaid: toCall + called,
      paidTonight: priced.filter((entry) => entry.settle === "tonight").length,
      paidLater: priced.filter((entry) => entry.settle === "settled").length,
      totalPaid: roundMoney(paid.reduce((sum, entry) => sum + entry.amount, 0)),
      lastPlayer: latest?.playerName || null,
      lastHand: latest?.hand || null,
      lastDate: latest?.date ?? null,
    };
  }
  if (promotion.kind === "instant") {
    const ordered = orderPromotionEntries(priced);
    return {
      kind: "instant",
      totalPaid: roundMoney(priced.reduce((sum, entry) => sum + entry.amount, 0)),
      hits: priced.length,
      lastPayout: ordered[0]?.amount ?? null,
    };
  }

  const inside = today >= promotion.startsOn && today <= promotion.endsOn;
  const won = [...wonDates(promotion, entries)].sort();
  const lastWonDate = won.at(-1) ?? null;
  return {
    kind: "cumulative",
    current: inside ? cumulativePrize(promotion, entries, today) : null,
    opening: roundMoney(promotion.startAmount ?? 0),
    climb: roundMoney(promotion.climbAmount ?? 0),
    totalPaid: roundMoney(won.reduce((sum, date) => sum + cumulativePrize(promotion, entries, date), 0)),
    lastWon: lastWonDate ? cumulativePrize(promotion, entries, lastWonDate) : null,
    lastWonDate,
    climbedDays: climbedDays(promotion, entries, today),
    todayRequirement: inside ? (requirementFor(promotion, today)?.label ?? null) : null,
  };
}

function climbedDays(promotion: PromotionRecord, entries: readonly PromotionEntryInput[], today: string) {
  if (today <= promotion.startsOn) return 0;
  const won = wonDates(promotion, entries);
  let cursor = addDays(today > promotion.endsOn ? addDays(promotion.endsOn, 1) : today, -1);
  let count = 0;
  while (cursor >= promotion.startsOn) {
    if (won.has(cursor)) break;
    count += 1;
    cursor = addDays(cursor, -1);
  }
  return count;
}

function wonDates(promotion: PromotionRecord, entries: readonly PromotionEntryInput[]) {
  return new Set(
    entries
      .filter(
        (entry) =>
          entry.promotionId === promotion.id &&
          entry.won &&
          entry.date >= promotion.startsOn &&
          entry.date <= promotion.endsOn,
      )
      .map((entry) => entry.date),
  );
}

export function handCards(rank: number | null): 0 | 1 | 2 {
  if (rank === 10) return 0;
  if (rank === 8 || rank === 7 || rank === 3) return 2;
  if (rank === null) return 0;
  return 1;
}

export function cardLabel(rank: number) {
  if (rank === 14) return "A";
  if (rank === 13) return "K";
  if (rank === 12) return "Q";
  if (rank === 11) return "J";
  return String(rank);
}

export function validHand(rank: number | null, high: number | null, low: number | null) {
  if (rank === null) return high === null && low === null;
  if (!HAND_RANKS.includes(rank as (typeof HAND_RANKS)[number])) return false;
  const card = (value: number | null) => value !== null && CARD_RANKS.includes(value as (typeof CARD_RANKS)[number]);
  if (rank === 10) return high === null && low === null;
  if (rank === 8 || rank === 7) return card(high) && card(low) && high !== low;
  if (rank === 3) return card(high) && card(low) && (high ?? 0) > (low ?? 0);
  return card(high) && low === null;
}

export function handScore(hand: { handRank: number | null; handHigh: number | null; handLow: number | null }) {
  if (!hand.handRank) return null;
  return hand.handRank * 10000 + (hand.handHigh ?? 0) * 100 + (hand.handLow ?? 0);
}

export function winningHands<T extends { handRank: number | null; handHigh: number | null; handLow: number | null }>(entries: readonly T[]) {
  let best = 0;
  for (const entry of entries) {
    const score = handScore(entry);
    if (score !== null && score > best) best = score;
  }
  if (best === 0) return [];
  return entries.filter((entry) => handScore(entry) === best);
}

export function dayIsClosed(days: readonly PromotionDay[], entries: readonly Pick<PromotionEntryInput, "promotionId" | "date" | "settle">[], promotionId: string, date: string) {
  const day = days.find((item) => item.promotionId === promotionId && item.date === date);
  if (day) return day.closed;
  return entries.some((entry) => entry.promotionId === promotionId && entry.date === date && entry.settle !== null);
}

export function callsWaiting(entries: readonly PromotionEntryInput[]) {
  return entries
    .filter((entry) => entry.settle === "call")
    .sort((left, right) => left.date.localeCompare(right.date) || left.time.localeCompare(right.time) || left.createdAt.localeCompare(right.createdAt));
}

export function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

export function addDays(date: string, days: number) {
  const [year, month, day] = date.split("-").map(Number);
  const next = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
  next.setUTCDate(next.getUTCDate() + days);
  return isoDate(next);
}

function isoDate(date: Date) {
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${date.getUTCFullYear()}-${month}-${day}`;
}

function isIsoDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}
