import { eachDay, PROMOTION_SPAN_DAYS, validHand, type ClimbMode, type PromotionKind, type Settle } from "@/lib/promotions/rules";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const PROMOTION_ERRORS = ["invalid", "forbidden", "not_found", "failed", "has_log", "taken"] as const;
export type PromotionError = (typeof PROMOTION_ERRORS)[number];

export type PromotionDraft = {
  name: string;
  kind: PromotionKind;
  startsOn: string;
  endsOn: string;
  climbMode: ClimbMode | null;
  startAmount: number | null;
  climbAmount: number | null;
  carryOver: boolean;
  requirements: { label: string; payout: number | null; appliesOn: string | null }[];
};

export type PromotionEntryDraft = {
  promotionId: string;
  date: string;
  time: string;
  requirementId: string;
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
};

export function parseMoney(value: string) {
  const trimmed = value.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const amount = Number(trimmed);
  if (!Number.isFinite(amount) || amount < 0 || amount > 999_999.99) return null;
  return Math.round(amount * 100) / 100;
}

export function parsePromotionDraft(input: {
  name: string;
  kind: string;
  startsOn: string;
  endsOn: string;
  climbMode: string;
  startAmount: string;
  climbAmount: string;
  carryOver?: boolean;
  requirements: { label: string; payout: string; appliesOn: string | null }[];
}): { ok: true; data: PromotionDraft } | { ok: false; error: "invalid" } {
  const name = input.name.trim();
  const startsOn = input.startsOn.trim();
  const endsOn = input.endsOn.trim();
  if (name.length < 1 || name.length > 80) return { ok: false, error: "invalid" };
  if (!DATE.test(startsOn) || !DATE.test(endsOn) || endsOn < startsOn) return { ok: false, error: "invalid" };
  const days = eachDay(startsOn, endsOn);
  if (days.length < 1 || days.length > PROMOTION_SPAN_DAYS || days.at(-1) !== endsOn) return { ok: false, error: "invalid" };
  if (input.kind !== "instant" && input.kind !== "cumulative" && input.kind !== "besthand") return { ok: false, error: "invalid" };

  if (input.kind === "besthand") {
    if (input.requirements.length !== 1) return { ok: false, error: "invalid" };
    const label = input.requirements[0]?.label.trim() ?? "";
    const payout = parseMoney(input.requirements[0]?.payout ?? "");
    if (label.length < 1 || label.length > 80 || payout === null) return { ok: false, error: "invalid" };
    return {
      ok: true,
      data: {
        name,
        kind: "besthand",
        startsOn,
        endsOn,
        climbMode: null,
        startAmount: null,
        climbAmount: null,
        carryOver: input.carryOver === true,
        requirements: [{ label, payout, appliesOn: null }],
      },
    };
  }

  if (input.kind === "instant") {
    if (input.requirements.length < 1 || input.requirements.length > 20) return { ok: false, error: "invalid" };
    const requirements = [];
    for (const requirement of input.requirements) {
      const label = requirement.label.trim();
      const payout = parseMoney(requirement.payout);
      if (label.length < 1 || label.length > 80 || payout === null) return { ok: false, error: "invalid" };
      requirements.push({ label, payout, appliesOn: null });
    }
    return {
      ok: true,
      data: {
        name,
        kind: "instant",
        startsOn,
        endsOn,
        climbMode: null,
        startAmount: null,
        climbAmount: null,
        carryOver: false,
        requirements,
      },
    };
  }

  if (input.climbMode !== "steady" && input.climbMode !== "daily") return { ok: false, error: "invalid" };
  const startAmount = parseMoney(input.startAmount);
  const climbAmount = parseMoney(input.climbAmount);
  if (startAmount === null || climbAmount === null) return { ok: false, error: "invalid" };

  if (input.climbMode === "steady") {
    const label = input.requirements[0]?.label.trim() ?? "";
    if (input.requirements.length !== 1 || label.length < 1 || label.length > 80) return { ok: false, error: "invalid" };
    return {
      ok: true,
      data: {
        name,
        kind: "cumulative",
        startsOn,
        endsOn,
        climbMode: "steady",
        startAmount,
        climbAmount,
        carryOver: false,
        requirements: [{ label, payout: null, appliesOn: null }],
      },
    };
  }

  if (input.requirements.length !== days.length) return { ok: false, error: "invalid" };
  const requirements = [];
  for (const date of days) {
    const requirement = input.requirements.find((item) => item.appliesOn === date);
    const label = requirement?.label.trim() ?? "";
    if (!requirement || label.length < 1 || label.length > 80) return { ok: false, error: "invalid" };
    requirements.push({ label, payout: null, appliesOn: date });
  }
  return {
    ok: true,
    data: {
      name,
      kind: "cumulative",
      startsOn,
      endsOn,
      climbMode: "daily",
      startAmount,
      climbAmount,
      carryOver: false,
      requirements,
    },
  };
}

export function parsePromotionEntryDraft(input: {
  promotionId: string;
  date: string;
  time: string;
  requirementId: string;
  won: boolean;
  comment: string;
  kind?: string;
  playerName?: string;
  playerPhone?: string;
  tableLabel?: string;
  seat?: string;
  hand?: string;
  handRank?: number | null;
  handHigh?: number | null;
  handLow?: number | null;
  settle?: string;
  paidOn?: string;
}): { ok: true; data: PromotionEntryDraft } | { ok: false; error: "invalid" } {
  const date = input.date.trim();
  const time = input.time.trim();
  const comment = input.comment.trim();
  if (!UUID.test(input.promotionId) || !UUID.test(input.requirementId)) return { ok: false, error: "invalid" };
  if (!DATE.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return { ok: false, error: "invalid" };
  if (!TIME.test(time)) return { ok: false, error: "invalid" };
  if (comment.length > 500) return { ok: false, error: "invalid" };

  if (input.kind === "besthand") {
    const playerName = input.playerName?.trim() ?? "";
    const playerPhone = input.playerPhone?.trim() ?? "";
    const tableLabel = input.tableLabel?.trim() ?? "";
    const seat = input.seat?.trim() ?? "";
    const hand = input.hand?.trim() ?? "";
    const settle = input.settle === "tonight" || input.settle === "call" || input.settle === "called" || input.settle === "settled" ? input.settle : null;
    const paidOn = input.paidOn?.trim() ?? "";
    const handRank = whole(input.handRank);
    const handHigh = whole(input.handHigh);
    const handLow = whole(input.handLow);
    if (playerName.length < 1 || playerName.length > 80 || hand.length < 1 || hand.length > 120) return { ok: false, error: "invalid" };
    if (playerPhone.length > 40 || tableLabel.length > 20 || seat.length > 20) return { ok: false, error: "invalid" };
    if (!validHand(handRank, handHigh, handLow)) return { ok: false, error: "invalid" };
    if ((settle === "call" || settle === "called" || settle === "settled") && playerPhone.length < 1) return { ok: false, error: "invalid" };
    if (settle === "settled" && (!DATE.test(paidOn) || paidOn < date)) return { ok: false, error: "invalid" };
    const paid = settle === "tonight" ? date : settle === "settled" ? paidOn : null;
    return {
      ok: true,
      data: {
        promotionId: input.promotionId,
        date,
        time,
        requirementId: input.requirementId,
        won: paid !== null,
        comment,
        playerName,
        playerPhone,
        tableLabel,
        seat,
        hand,
        handRank,
        handHigh,
        handLow,
        settle,
        paidOn: paid,
      },
    };
  }

  return {
    ok: true,
    data: {
      promotionId: input.promotionId,
      date,
      time,
      requirementId: input.requirementId,
      won: input.won,
      comment,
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
    },
  };
}

function whole(value: number | null | undefined) {
  if (value === null || value === undefined) return null;
  return Number.isInteger(value) ? value : null;
}
