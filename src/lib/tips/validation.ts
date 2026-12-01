const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type TipError = "invalid" | "forbidden" | "not_found" | "unavailable" | "failed";

export type ManualTipKind = "cash" | "tournament" | "other";

export function parseTipDuration(hours: string, minutes: string): number | null {
  const hourText = hours.trim() === "" ? "0" : hours.trim();
  const minuteText = minutes.trim() === "" ? "0" : minutes.trim();
  if (!/^\d{1,2}$/.test(hourText) || !/^\d{1,2}$/.test(minuteText)) return null;
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (hour > 24 || minute > 59) return null;
  const total = hour * 60 + minute;
  if (total < 1 || total > 24 * 60) return null;
  return total;
}

export function tipAmountDraft(value: string): string {
  const cleaned = value.replace(/[^\d.,]/g, "");
  const index = cleaned.search(/[.,]/);
  if (index === -1) return cleaned;
  const head = cleaned.slice(0, index);
  const mark = cleaned[index] ?? ".";
  const tail = cleaned.slice(index + 1).replace(/\D/g, "").slice(0, 2);
  return `${head}${mark}${tail}`;
}

export function formatTipAmount(amount: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: false,
  }).format(amount);
}

export function formatTipMoney(amount: number, locale: string): string {
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return `${formatted} $`;
}

export function parseTipAmount(value: string): number | null {
  const cleaned = value.trim().replace(",", ".").replace(/\.$/, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const amount = Number(cleaned);
  if (!Number.isFinite(amount) || amount < 0 || amount > 999999.99) return null;
  return Math.round(amount * 100) / 100;
}

export function parseTipSave(input: {
  id: unknown;
  userId: unknown;
  workDate: unknown;
  shiftId: unknown;
  amount: unknown;
  kind?: unknown;
  minutes?: unknown;
}):
  | { ok: true; id: string | null; userId: string; workDate: string; shiftId: string | null; amount: number; kind: ManualTipKind | null; minutes: number | null }
  | { ok: false; error: TipError } {
  const id = input.id == null || input.id === "" ? null : input.id;
  const shiftId = input.shiftId == null || input.shiftId === "" ? null : input.shiftId;
  const amount = typeof input.amount === "number" ? input.amount : Number(input.amount);
  if ((id !== null && (typeof id !== "string" || !UUID.test(id))) || typeof input.userId !== "string" || !UUID.test(input.userId)) {
    return { ok: false, error: "invalid" };
  }
  if (typeof input.workDate !== "string" || !DAY.test(input.workDate)) return { ok: false, error: "invalid" };
  if (shiftId !== null && (typeof shiftId !== "string" || !UUID.test(shiftId))) return { ok: false, error: "invalid" };
  if (!Number.isFinite(amount) || amount < 0 || amount > 999999.99) return { ok: false, error: "invalid" };
  const rounded = Math.round(amount * 100) / 100;
  if (shiftId) return { ok: true, id, userId: input.userId, workDate: input.workDate, shiftId, amount: rounded, kind: null, minutes: null };
  const kind = input.kind === "cash" || input.kind === "tournament" || input.kind === "other" ? input.kind : null;
  const minutes = typeof input.minutes === "number" ? input.minutes : Number(input.minutes);
  if (!kind || !Number.isInteger(minutes) || minutes < 1 || minutes > 24 * 60) return { ok: false, error: "invalid" };
  return { ok: true, id, userId: input.userId, workDate: input.workDate, shiftId, amount: rounded, kind, minutes };
}
