import assert from "node:assert/strict";
import test from "node:test";

import {
  previousTipRange,
  resolveTipLogs,
  tipHours,
  tipPeriodRange,
  tipReport,
  type TipLog,
  type TipShift,
} from "./stats.ts";

const alex = "11111111-1111-4111-8111-111111111111";
const sam = "22222222-2222-4222-8222-222222222222";

function log(partial: Partial<TipLog> & Pick<TipLog, "id" | "userId" | "workDate" | "amount">): TipLog {
  return {
    shiftId: null,
    startMinutes: null,
    endMinutes: null,
    kind: null,
    ...partial,
  };
}

test("tip hours come from the shift window", () => {
  assert.equal(tipHours(0, 480), 8);
  assert.equal(tipHours(null, 480), 0);
});

test("a month and a week stay on calendar bounds", () => {
  assert.deepEqual(tipPeriodRange("month", "2026-12-01"), { start: "2026-12-01", end: "2026-12-31" });
  assert.deepEqual(tipPeriodRange("week", "2026-12-01"), { start: "2026-11-30", end: "2026-12-06" });
  assert.deepEqual(previousTipRange({ start: "2026-12-01", end: "2026-12-31" }), {
    start: "2026-10-31",
    end: "2026-11-30",
  });
});

test("the hourly rate uses linked hours and leaves an unlinked tip out of the rate", () => {
  const logs = [
    log({
      id: "a",
      userId: alex,
      workDate: "2026-12-01",
      amount: 160,
      shiftId: "shift-a",
      startMinutes: 0,
      endMinutes: 480,
      kind: "cash",
    }),
    log({ id: "b", userId: alex, workDate: "2026-12-01", amount: 40 }),
  ];
  const report = tipReport(logs, [], tipPeriodRange("month", "2026-12-01"), "month");
  assert.equal(report.total, 200);
  assert.equal(report.hours, 8);
  assert.equal(report.perHour, 20);
  assert.equal(report.perDay, 200);
  assert.equal(report.unlinkedAmount, 40);
  assert.equal(report.byPerson[0]?.perHour, 20);
  assert.equal(report.byPerson[0]?.amount, 200);
});

test("a tip without a shift uses the time and kind that were entered", () => {
  const logs = [
    log({
      id: "manual",
      userId: alex,
      workDate: "2026-12-01",
      amount: 90,
      startMinutes: 0,
      endMinutes: 90,
      kind: "other",
    }),
  ];
  const report = tipReport(logs, [], { start: "2026-12-01", end: "2026-12-01" }, "week");
  assert.equal(report.hours, 1.5);
  assert.equal(report.perHour, 60);
  assert.equal(report.unlinkedAmount, 0);
  assert.equal(report.byKind[0]?.kind, "other");
});

test("a double splits the earlier shift from the later one", () => {
  const logs = [
    log({
      id: "early",
      userId: alex,
      workDate: "2026-12-01",
      amount: 80,
      shiftId: "early",
      startMinutes: 0,
      endMinutes: 480,
      kind: "cash",
    }),
    log({
      id: "late",
      userId: alex,
      workDate: "2026-12-01",
      amount: 120,
      shiftId: "late",
      startMinutes: 480,
      endMinutes: 720,
      kind: "tournament",
    }),
  ];
  const report = tipReport(logs, [], { start: "2026-12-01", end: "2026-12-01" }, "week");
  assert.equal(report.doubles.days, 1);
  assert.equal(report.doubles.earlierPerHour, 10);
  assert.equal(report.doubles.laterPerHour, 30);
  assert.equal(report.perHour, 200 / 12);
});

test("a shift with no tip stays open, and a live shift replaces a stale window", () => {
  const shifts: TipShift[] = [
    { id: "shift-1", userId: sam, workDate: "2026-12-02", kind: "cash", startMinutes: 60, endMinutes: 540 },
    { id: "shift-2", userId: alex, workDate: "2026-12-02", kind: "tournament", startMinutes: 120, endMinutes: 600 },
  ];
  const logs = [
    log({
      id: "kept",
      userId: alex,
      workDate: "2026-12-01",
      amount: 50,
      shiftId: "shift-2",
      startMinutes: 0,
      endMinutes: 60,
      kind: "cash",
    }),
  ];
  const resolved = resolveTipLogs(logs, shifts);
  assert.equal(resolved[0]?.workDate, "2026-12-02");
  assert.equal(resolved[0]?.kind, "tournament");
  assert.equal(tipHours(resolved[0]?.startMinutes ?? null, resolved[0]?.endMinutes ?? null), 8);
  const report = tipReport(resolved, shifts, { start: "2026-12-01", end: "2026-12-02" }, "week");
  assert.equal(report.openShifts, 1);
  assert.equal(report.openHours, 8);
  assert.equal(report.latestOpenDate, "2026-12-02");
  assert.equal(report.bestRate?.date, "2026-12-02");
});
