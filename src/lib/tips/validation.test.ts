import assert from "node:assert/strict";
import test from "node:test";

import { formatTipAmount, formatTipMoney, parseTipAmount, parseTipDuration, parseTipSave, tipAmountDraft } from "./validation.ts";

test("an amount field keeps digits and one decimal separator", () => {
  assert.equal(tipAmountDraft("12a"), "12");
  assert.equal(tipAmountDraft("18,5x0"), "18,50");
  assert.equal(tipAmountDraft("abc"), "");
  assert.equal(tipAmountDraft("18.255"), "18.25");
});

test("a tip amount is shown with two decimals and a dollar sign", () => {
  assert.equal(formatTipAmount(18.5, "en"), "18.50");
  assert.equal(formatTipAmount(18.5, "fr"), "18,50");
  assert.equal(formatTipMoney(1234, "en"), "1,234.00 $");
  assert.match(formatTipMoney(1234, "fr"), /^1[\s\u00a0\u202f]234,00 \$$/);
});

test("a tip amount accepts a comma and two decimals", () => {
  assert.equal(parseTipAmount("160"), 160);
  assert.equal(parseTipAmount("18,5"), 18.5);
  assert.equal(parseTipAmount("90."), 90);
  assert.equal(parseTipAmount("18.255"), null);
  assert.equal(parseTipAmount(""), null);
  assert.equal(parseTipAmount("0"), 0);
});

test("a tip without a shift needs a kind and a duration", () => {
  assert.equal(parseTipDuration("4", "30"), 270);
  assert.equal(parseTipDuration("", "45"), 45);
  assert.equal(parseTipDuration("0", "0"), null);
  assert.equal(parseTipDuration("24", "1"), null);
  const saved = parseTipSave({
    id: null,
    userId: "11111111-1111-4111-8111-111111111111",
    workDate: "2026-12-01",
    shiftId: null,
    amount: 40,
    kind: "other",
    minutes: 90,
  });
  assert.equal(saved.ok && saved.kind, "other");
  assert.equal(saved.ok && saved.minutes, 90);
  assert.equal(
    parseTipSave({
      id: null,
      userId: "11111111-1111-4111-8111-111111111111",
      workDate: "2026-12-01",
      shiftId: null,
      amount: 40,
    }).ok,
    false,
  );
});

test("a tip save requires a person, a day, and an amount", () => {
  const saved = parseTipSave({
    id: "",
    userId: "11111111-1111-4111-8111-111111111111",
    workDate: "2026-12-01",
    shiftId: "22222222-2222-4222-8222-222222222222",
    amount: 40,
  });
  assert.equal(saved.ok, true);
  assert.equal(parseTipSave({ id: null, userId: "nope", workDate: "2026-12-01", shiftId: null, amount: 10 }).ok, false);
});
