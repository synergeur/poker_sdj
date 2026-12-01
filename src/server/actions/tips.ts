"use server";

import type { TipLog } from "@/lib/tips/stats";
import { parseTipSave, type ManualTipKind, type TipError } from "@/lib/tips/validation";
import { deleteTipLog, saveTipLog } from "@/server/services/tips";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function saveTipAction(input: {
  id: string | null;
  userId: string;
  workDate: string;
  shiftId: string | null;
  amount: number;
  kind?: ManualTipKind | null;
  minutes?: number | null;
}): Promise<{ ok: true; log: TipLog } | { ok: false; error: TipError }> {
  const parsed = parseTipSave(input);
  if (!parsed.ok) return parsed;
  return saveTipLog(parsed);
}

export async function deleteTipAction(id: string): Promise<{ ok: true } | { ok: false; error: TipError }> {
  if (!UUID.test(id)) return { ok: false, error: "invalid" };
  return deleteTipLog(id);
}
