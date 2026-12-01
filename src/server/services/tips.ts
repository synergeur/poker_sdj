import "server-only";

import type { TipKind, TipLog, TipShift } from "@/lib/tips/stats";
import type { TipError } from "@/lib/tips/validation";
import { createClient } from "@/lib/supabase/server";
import { organizationFromRequest } from "@/server/services/scopes";

export type TipPageData =
  | { ok: false; error: TipError }
  | { ok: true; allowed: false; organizationName: string }
  | { ok: true; allowed: true; organizationName: string; userId: string; shifts: TipShift[]; logs: TipLog[] };

const KINDS = new Set<TipKind>(["cash", "tournament", "cashier", "other"]);

function mapError(error: { code?: string; message?: string } | null): TipError {
  const message = `${error?.code ?? ""} ${error?.message ?? ""}`.toLowerCase();
  if (message.includes("not_found") || error?.code === "P0002") return "not_found";
  if (message.includes("invalid") || error?.code === "22023") return "invalid";
  if (message.includes("forbidden") || error?.code === "42501") return "forbidden";
  if (message.includes("pgrst") || message.includes("could not find") || message.includes("does not exist")) return "unavailable";
  return "failed";
}

function asList(value: unknown) {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

function whole(value: unknown) {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  return null;
}

function money(value: unknown) {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) ? amount : null;
}

function logFrom(value: unknown): TipLog | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const amount = money(row.amount);
  const kind = KINDS.has(row.kind as TipKind) ? (row.kind as TipKind) : null;
  if (typeof row.id !== "string" || typeof row.user_id !== "string" || !text(row.work_date) || amount == null) return null;
  return {
    id: row.id,
    userId: row.user_id,
    workDate: text(row.work_date).slice(0, 10),
    shiftId: typeof row.shift_id === "string" ? row.shift_id : null,
    amount,
    startMinutes: whole(row.start_minutes),
    endMinutes: whole(row.end_minutes),
    kind,
  };
}

function shiftFrom(value: unknown): TipShift | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const start = whole(row.start_minutes);
  const end = whole(row.end_minutes);
  if (
    typeof row.id !== "string" ||
    typeof row.user_id !== "string" ||
    !text(row.work_date) ||
    !KINDS.has(row.kind as TipKind) ||
    start == null ||
    end == null
  ) {
    return null;
  }
  return {
    id: row.id,
    userId: row.user_id,
    workDate: text(row.work_date).slice(0, 10),
    kind: row.kind as TipKind,
    startMinutes: start,
    endMinutes: end,
  };
}

export async function loadTips(allowed: boolean): Promise<TipPageData> {
  const organization = await organizationFromRequest();
  if (!organization) return { ok: false, error: "forbidden" };
  if (!allowed) return { ok: true, allowed: false, organizationName: organization.name };

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return { ok: false, error: "forbidden" };
  const userId = auth.user.id;
  const { data, error } = await supabase.rpc("tip_board", { p_organization_id: organization.id });
  if (error) return { ok: false, error: mapError(error) };
  const board = (data ?? {}) as { shifts?: unknown; logs?: unknown };
  return {
    ok: true,
    allowed: true,
    organizationName: organization.name,
    userId,
    shifts: asList(board.shifts).map(shiftFrom).filter((shift): shift is TipShift => shift !== null && shift.userId === userId),
    logs: asList(board.logs).map(logFrom).filter((log): log is TipLog => log !== null && log.userId === userId),
  };
}

export async function saveTipLog(input: {
  id: string | null;
  userId: string;
  workDate: string;
  shiftId: string | null;
  amount: number;
  kind: "cash" | "tournament" | "other" | null;
  minutes: number | null;
}): Promise<{ ok: true; log: TipLog } | { ok: false; error: TipError }> {
  const organization = await organizationFromRequest();
  if (!organization) return { ok: false, error: "forbidden" };
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user || auth.user.id !== input.userId) return { ok: false, error: "forbidden" };
  const { data, error } = await supabase.rpc("save_tip_log", {
    p_organization_id: organization.id,
    p_id: input.id,
    p_user_id: auth.user.id,
    p_work_date: input.workDate,
    p_shift_id: input.shiftId,
    p_amount: input.amount,
    p_kind: input.kind,
    p_minutes: input.minutes,
  });
  if (error) return { ok: false, error: mapError(error) };
  const log = logFrom(data);
  if (!log) return { ok: false, error: "failed" };
  return { ok: true, log };
}

export async function deleteTipLog(id: string): Promise<{ ok: true } | { ok: false; error: TipError }> {
  const organization = await organizationFromRequest();
  if (!organization) return { ok: false, error: "forbidden" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_tip_log", {
    p_organization_id: organization.id,
    p_id: id,
  });
  if (error) return { ok: false, error: mapError(error) };
  return { ok: true };
}
