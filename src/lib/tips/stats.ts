import { shiftDate } from "@/lib/schedule/week";

export type TipKind = "cash" | "tournament" | "cashier" | "other";
export type TipPeriod = "week" | "month" | "year";

export type TipLog = {
  id: string;
  userId: string;
  workDate: string;
  shiftId: string | null;
  amount: number;
  startMinutes: number | null;
  endMinutes: number | null;
  kind: TipKind | null;
};

export type TipShift = {
  id: string;
  userId: string;
  workDate: string;
  kind: TipKind;
  startMinutes: number;
  endMinutes: number;
};

export type TipRange = { start: string; end: string };

export function tipHours(start: number | null, end: number | null) {
  if (start == null || end == null || end <= start) return 0;
  return (end - start) / 60;
}

export function resolveTipLogs(logs: readonly TipLog[], shifts: readonly TipShift[]): TipLog[] {
  const byId = new Map(shifts.map((shift) => [shift.id, shift]));
  return logs.map((log) => {
    if (!log.shiftId) return log;
    const shift = byId.get(log.shiftId);
    if (!shift) return log;
    return {
      ...log,
      userId: shift.userId,
      workDate: shift.workDate,
      startMinutes: shift.startMinutes,
      endMinutes: shift.endMinutes,
      kind: shift.kind,
    };
  });
}

export function tipPeriodRange(period: TipPeriod, anchor: string): TipRange {
  const [year, month] = anchor.split("-").map(Number);
  if (period === "year") return { start: `${year}-01-01`, end: `${year}-12-31` };
  if (period === "month") {
    const last = new Date(Date.UTC(year ?? 1970, month ?? 1, 0)).getUTCDate();
    const mm = String(month).padStart(2, "0");
    return { start: `${year}-${mm}-01`, end: `${year}-${mm}-${String(last).padStart(2, "0")}` };
  }
  const [y, m, d] = anchor.split("-").map(Number);
  const date = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
  const start = shiftDate(anchor, -((date.getUTCDay() + 6) % 7));
  return { start, end: shiftDate(start, 6) };
}

export function shiftTipAnchor(anchor: string, period: TipPeriod, direction: -1 | 1) {
  const range = tipPeriodRange(period, anchor);
  return direction < 0 ? shiftDate(range.start, -1) : shiftDate(range.end, 1);
}

export function previousTipRange(range: TipRange): TipRange {
  const end = shiftDate(range.start, -1);
  const days = Math.round((Date.parse(`${range.end}T00:00:00Z`) - Date.parse(`${range.start}T00:00:00Z`)) / 86400000);
  return { start: shiftDate(end, -days), end };
}

export function datesInRange(range: TipRange) {
  const dates: string[] = [];
  let cursor = range.start;
  while (cursor <= range.end && dates.length < 400) {
    dates.push(cursor);
    cursor = shiftDate(cursor, 1);
  }
  return dates;
}

type DayRoll = { date: string; amount: number; linked: number; hours: number };

export type PersonStat = {
  userId: string;
  amount: number;
  hours: number;
  shifts: number;
  perHour: number | null;
  share: number;
};

export type KindStat = {
  kind: TipKind | "unlinked";
  amount: number;
  hours: number;
  perHour: number | null;
};

export type WeekdayStat = {
  weekday: number;
  amount: number;
  hours: number;
  days: number;
  perHour: number | null;
  perDay: number | null;
};

export type TipReport = {
  total: number;
  days: number;
  entries: number;
  hours: number;
  perHour: number | null;
  perDay: number | null;
  perShift: number | null;
  linkedAmount: number;
  unlinkedAmount: number;
  unlinkedCount: number;
  openShifts: number;
  openHours: number;
  latestOpenDate: string | null;
  byPerson: PersonStat[];
  byKind: KindStat[];
  byWeekday: WeekdayStat[];
  doubles: {
    days: number;
    earlierAmount: number;
    earlierHours: number;
    earlierPerHour: number | null;
    laterAmount: number;
    laterHours: number;
    laterPerHour: number | null;
  };
  bestDay: { date: string; amount: number } | null;
  bestRate: { date: string; perHour: number } | null;
  daily: Array<{ date: string; amount: number; hours: number; perHour: number | null }>;
  buckets: Array<{ key: string; amount: number; hours: number; perHour: number | null }>;
};

export function tipReport(
  logs: readonly TipLog[],
  shifts: readonly TipShift[],
  range: TipRange,
  period: TipPeriod,
): TipReport {
  const chosen = logs.filter((log) => log.workDate >= range.start && log.workDate <= range.end);
  const days = new Map<string, DayRoll>();
  const people = new Map<string, { amount: number; linked: number; hours: number; shifts: number }>();
  const kinds = new Map<TipKind | "unlinked", { amount: number; hours: number }>();
  let total = 0;
  let linkedAmount = 0;
  let unlinkedAmount = 0;
  let unlinkedCount = 0;
  let hours = 0;

  for (const log of chosen) {
    const span = tipHours(log.startMinutes, log.endMinutes);
    const linked = span > 0;
    total += log.amount;
    if (linked) {
      linkedAmount += log.amount;
      hours += span;
    } else {
      unlinkedAmount += log.amount;
      unlinkedCount += 1;
    }
    const day = days.get(log.workDate) ?? { date: log.workDate, amount: 0, linked: 0, hours: 0 };
    day.amount += log.amount;
    if (linked) {
      day.linked += log.amount;
      day.hours += span;
    }
    days.set(log.workDate, day);

    const person = people.get(log.userId) ?? { amount: 0, linked: 0, hours: 0, shifts: 0 };
    person.amount += log.amount;
    person.shifts += 1;
    if (linked) {
      person.linked += log.amount;
      person.hours += span;
    }
    people.set(log.userId, person);

    const kind = linked && log.kind ? log.kind : "unlinked";
    const kindRoll = kinds.get(kind) ?? { amount: 0, hours: 0 };
    kindRoll.amount += log.amount;
    if (linked) kindRoll.hours += span;
    kinds.set(kind, kindRoll);
  }

  const loggedShifts = new Set(chosen.map((log) => log.shiftId).filter((id): id is string => Boolean(id)));
  let openShifts = 0;
  let openHours = 0;
  let latestOpenDate: string | null = null;
  for (const shift of shifts) {
    if (shift.workDate < range.start || shift.workDate > range.end || loggedShifts.has(shift.id)) continue;
    openShifts += 1;
    openHours += tipHours(shift.startMinutes, shift.endMinutes);
    if (!latestOpenDate || shift.workDate > latestOpenDate) latestOpenDate = shift.workDate;
  }

  const daily = datesInRange(range).map((date) => {
    const day = days.get(date);
    return {
      date,
      amount: day?.amount ?? 0,
      hours: day?.hours ?? 0,
      perHour: day && day.hours > 0 ? day.linked / day.hours : null,
    };
  });

  const bestDay = [...days.values()].reduce<{ date: string; amount: number } | null>((best, day) => {
    if (day.amount <= 0) return best;
    if (!best || day.amount > best.amount || (day.amount === best.amount && day.date > best.date)) {
      return { date: day.date, amount: day.amount };
    }
    return best;
  }, null);

  const bestRate = [...days.values()].reduce<{ date: string; perHour: number } | null>((best, day) => {
    if (day.hours <= 0) return best;
    const perHour = day.linked / day.hours;
    if (!best || perHour > best.perHour) return { date: day.date, perHour };
    return best;
  }, null);

  const doubles = doubleSplit(chosen);
  const byWeekday = weekdayStats(days);

  return {
    total,
    days: days.size,
    entries: chosen.length,
    hours,
    perHour: hours > 0 ? linkedAmount / hours : null,
    perDay: days.size > 0 ? total / days.size : null,
    perShift: chosen.length > 0 ? total / chosen.length : null,
    linkedAmount,
    unlinkedAmount,
    unlinkedCount,
    openShifts,
    openHours,
    latestOpenDate,
    byPerson: [...people.entries()]
      .map(([userId, person]) => ({
        userId,
        amount: person.amount,
        hours: person.hours,
        shifts: person.shifts,
        perHour: person.hours > 0 ? person.linked / person.hours : null,
        share: total > 0 ? person.amount / total : 0,
      }))
      .sort((a, b) => (b.perHour ?? -1) - (a.perHour ?? -1) || b.amount - a.amount),
    byKind: (["cash", "tournament", "cashier", "other", "unlinked"] as const)
      .filter((kind) => kinds.has(kind))
      .map((kind) => {
        const roll = kinds.get(kind)!;
        return { kind, amount: roll.amount, hours: roll.hours, perHour: roll.hours > 0 ? roll.amount / roll.hours : null };
      }),
    byWeekday,
    doubles,
    bestDay,
    bestRate,
    daily,
    buckets: period === "year" ? monthBuckets(daily) : daily.map((day) => ({ key: day.date, amount: day.amount, hours: day.hours, perHour: day.perHour })),
  };
}

function doubleSplit(logs: readonly TipLog[]) {
  const groups = new Map<string, TipLog[]>();
  for (const log of logs) {
    if (tipHours(log.startMinutes, log.endMinutes) <= 0) continue;
    const key = `${log.userId}:${log.workDate}`;
    const list = groups.get(key) ?? [];
    list.push(log);
    groups.set(key, list);
  }
  let days = 0;
  let earlierAmount = 0;
  let earlierHours = 0;
  let laterAmount = 0;
  let laterHours = 0;
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    days += 1;
    const ordered = [...group].sort((a, b) => (a.startMinutes ?? 0) - (b.startMinutes ?? 0));
    const [first, ...rest] = ordered;
    if (!first) continue;
    earlierAmount += first.amount;
    earlierHours += tipHours(first.startMinutes, first.endMinutes);
    for (const later of rest) {
      laterAmount += later.amount;
      laterHours += tipHours(later.startMinutes, later.endMinutes);
    }
  }
  return {
    days,
    earlierAmount,
    earlierHours,
    earlierPerHour: earlierHours > 0 ? earlierAmount / earlierHours : null,
    laterAmount,
    laterHours,
    laterPerHour: laterHours > 0 ? laterAmount / laterHours : null,
  };
}

function weekdayStats(days: Map<string, DayRoll>): WeekdayStat[] {
  const rolls = Array.from({ length: 7 }, (_, weekday) => ({ weekday, amount: 0, hours: 0, linked: 0, days: 0 }));
  for (const day of days.values()) {
    const [year, month, date] = day.date.split("-").map(Number);
    const utc = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, date ?? 1));
    const weekday = (utc.getUTCDay() + 6) % 7;
    const roll = rolls[weekday];
    if (!roll) continue;
    roll.amount += day.amount;
    roll.hours += day.hours;
    roll.linked += day.linked;
    roll.days += 1;
  }
  return rolls.map((roll) => ({
    weekday: roll.weekday,
    amount: roll.amount,
    hours: roll.hours,
    days: roll.days,
    perHour: roll.hours > 0 ? roll.linked / roll.hours : null,
    perDay: roll.days > 0 ? roll.amount / roll.days : null,
  }));
}

function monthBuckets(daily: Array<{ date: string; amount: number; hours: number; perHour: number | null }>) {
  const months = new Map<string, { amount: number; hours: number; linked: number }>();
  for (const day of daily) {
    const key = day.date.slice(0, 7);
    const roll = months.get(key) ?? { amount: 0, hours: 0, linked: 0 };
    roll.amount += day.amount;
    roll.hours += day.hours;
    roll.linked += (day.perHour ?? 0) * day.hours;
    months.set(key, roll);
  }
  return [...months.entries()].map(([key, roll]) => ({
    key,
    amount: roll.amount,
    hours: roll.hours,
    perHour: roll.hours > 0 ? roll.linked / roll.hours : null,
  }));
}
