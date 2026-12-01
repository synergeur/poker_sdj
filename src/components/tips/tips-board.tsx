"use client";

import { Calendar, ChartColumn, ChevronLeft, ChevronRight, Clock, Coins, Copy, Dices, Layers, Plus, Trash2, Wallet } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState, type KeyboardEvent } from "react";

import { TimeField } from "@/components/employees/time-field";
import { Button } from "@/components/ui/button";
import { formatScheduleMinutes } from "@/lib/schedule/bands";
import {
  previousTipRange,
  resolveTipLogs,
  shiftTipAnchor,
  tipHours,
  tipPeriodRange,
  tipReport,
  type TipKind,
  type TipLog,
  type TipPeriod,
  type TipShift,
} from "@/lib/tips/stats";
import { formatTipAmount, formatTipMoney, parseTipAmount, parseTipDuration, tipAmountDraft, type ManualTipKind } from "@/lib/tips/validation";
import { deleteTipAction, saveTipAction } from "@/server/actions/tips";

export function TipsBoard({
  employeeId,
  shifts,
  logs: initialLogs,
}: {
  employeeId: string;
  shifts: TipShift[];
  logs: TipLog[];
}) {
  const t = useTranslations("tips");
  const locale = useLocale();
  const today = useMemo(localToday, []);
  const [logs, setLogs] = useState(initialLogs);
  const [period, setPeriod] = useState<TipPeriod>("month");
  const [anchor, setAnchor] = useState(today);
  const [day, setDay] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [looseAmount, setLooseAmount] = useState("");
  const [looseKind, setLooseKind] = useState<ManualTipKind>("cash");
  const [looseTime, setLooseTime] = useState("");

  const resolved = useMemo(() => resolveTipLogs(logs, shifts), [logs, shifts]);
  const range = useMemo(() => tipPeriodRange(period, anchor), [period, anchor]);
  const report = useMemo(() => tipReport(resolved, shifts, range, period), [resolved, shifts, range, period]);
  const previous = useMemo(
    () => tipReport(resolved, shifts, previousTipRange(range), period),
    [resolved, shifts, range, period],
  );
  const cash = (amount: number) => formatTipMoney(amount, locale);

  const dayShifts = shifts.filter((shift) => shift.workDate === day).sort((a, b) => a.startMinutes - b.startMinutes || a.userId.localeCompare(b.userId));
  const looseLogs = logs.filter((log) => !log.shiftId && log.workDate === day);
  const groups = groupShifts(dayShifts);

  function rate(amount: number | null) {
    return amount == null ? "—" : `${cash(amount)}${t("perHourSuffix")}`;
  }

  function showDay(next: string) {
    setDay(next);
    setError(null);
  }

  async function commitShift(shift: TipShift) {
    const key = `shift:${shift.id}`;
    if (!(key in drafts)) return;
    const raw = drafts[key] ?? "";
    const existing = logs.find((log) => log.shiftId === shift.id) ?? null;
    if (!raw.trim()) {
      if (existing) await removeLog(existing.id);
      else setDrafts((current) => dropKey(current, key));
      return;
    }
    const amount = parseTipAmount(raw);
    if (amount == null) {
      setError(t("errors.invalid"));
      return;
    }
    if (existing && existing.amount === amount) {
      setDrafts((current) => dropKey(current, key));
      return;
    }
    await store({ id: existing?.id ?? null, userId: shift.userId, workDate: shift.workDate, shiftId: shift.id, amount }, key);
  }

  async function commitLoose() {
    const amount = parseTipAmount(looseAmount);
    const [hours = "", minutes = ""] = looseTime.split(":");
    const duration = parseTipDuration(hours, minutes);
    if (amount == null || duration == null) {
      setError(t("errors.invalid"));
      return;
    }
    const saved = await store(
      { id: null, userId: employeeId, workDate: day, shiftId: null, amount, kind: looseKind, minutes: duration },
      "loose",
    );
    if (saved) {
      setLooseAmount("");
      setLooseTime("");
      setLooseKind("cash");
    }
  }

  async function moveLoose(log: TipLog, shift: TipShift) {
    setSaving(log.id);
    setError(null);
    const saved = await saveTipAction({
      id: null,
      userId: shift.userId,
      workDate: shift.workDate,
      shiftId: shift.id,
      amount: log.amount,
    });
    if (!saved.ok) {
      setSaving(null);
      setError(t(`errors.${saved.error}`));
      return;
    }
    const removed = await deleteTipAction(log.id);
    setSaving(null);
    if (!removed.ok) {
      setLogs((current) => upsert(current, saved.log));
      setError(t(`errors.${removed.error}`));
      return;
    }
    setLogs((current) => upsert(current.filter((item) => item.id !== log.id), saved.log));
  }

  async function store(
    input: {
      id: string | null;
      userId: string;
      workDate: string;
      shiftId: string | null;
      amount: number;
      kind?: ManualTipKind | null;
      minutes?: number | null;
    },
    key: string,
  ) {
    setSaving(key);
    setError(null);
    const result = await saveTipAction(input);
    setSaving(null);
    if (!result.ok) {
      setError(t(`errors.${result.error}`));
      return false;
    }
    setLogs((current) => upsert(current, result.log));
    setDrafts((current) => dropKey(current, key));
    return true;
  }

  async function removeLog(id: string) {
    setSaving(id);
    setError(null);
    const result = await deleteTipAction(id);
    setSaving(null);
    if (!result.ok) {
      setError(t(`errors.${result.error}`));
      return;
    }
    setLogs((current) => current.filter((log) => log.id !== id));
    setDrafts((current) => dropKey(current, id));
  }

  const scheduled = shifts.filter((shift) => shift.workDate >= range.start && shift.workDate <= range.end).length;
  const hourChange = change(report.perHour, previous.perHour);
  const totalChange = change(report.total, previous.total);
  const bestWeekday = report.byWeekday.reduce<(typeof report.byWeekday)[number] | null>((best, item) => {
    if (item.perHour == null) return best;
    if (!best || item.perHour > (best.perHour ?? 0)) return item;
    return best;
  }, null);
  const chartMax = niceMax(Math.max(0, ...report.buckets.map((bucket) => bucket.amount)));
  const axis = [1, 0.8, 0.6, 0.4, 0.2, 0].map((part) => chartMax * part);
  const summary = daySummary(day, dayShifts, logs, cash, t, rate);
  const hourHint = hourChange == null ? `(${t("linkedHours", { hours: hoursText(report.hours) })})` : t("compared", { change: percent(hourChange), hours: hoursText(report.hours) });

  return (
    <main className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto p-3 lg:overflow-hidden lg:p-4">
      <div className="grid w-full gap-3 lg:min-h-0 lg:flex-1 lg:grid-rows-[auto_auto_minmax(0,1.2fr)_minmax(0,0.9fr)]">
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-2xl bg-violet-600/20 text-violet-200">
              <Wallet size={20} aria-hidden="true" />
            </span>
            <div>
              <h1 className="font-display text-2xl font-semibold text-white">{t("title")}</h1>
              <p className="text-sm text-violet-100/60">{t("subtitle")}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-full border border-white/10 bg-[#141226] p-1">
              {(["week", "month", "year"] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-pressed={period === item}
                  onClick={() => setPeriod(item)}
                  className={item === period ? "rounded-full bg-violet-600 px-3 py-1.5 text-sm font-semibold text-white" : "rounded-full px-3 py-1.5 text-sm font-semibold text-violet-100/75"}
                >
                  {t(item)}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <button type="button" aria-label={t("previous")} onClick={() => setAnchor(shiftTipAnchor(anchor, period, -1))} className="grid size-9 place-items-center rounded-full border border-white/10 bg-[#141226] text-violet-50">
                <ChevronLeft size={16} />
              </button>
              <p className="flex h-9 min-w-40 items-center justify-center gap-2 rounded-full border border-white/10 bg-[#141226] px-3 text-sm font-semibold text-white">
                <Calendar size={14} className="text-violet-200" aria-hidden="true" />
                {periodLabel(period, range, locale)}
              </p>
              <button type="button" aria-label={t("next")} onClick={() => setAnchor(shiftTipAnchor(anchor, period, 1))} className="grid size-9 place-items-center rounded-full border border-white/10 bg-[#141226] text-violet-50">
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </header>

        <section className="grid shrink-0 grid-cols-2 gap-3 md:grid-cols-5">
          <Metric icon={Coins} label={t("perHour")} value={rate(report.perHour)} hint={hourHint} tone={hourChange} emphasis />
          <Metric
            icon={Wallet}
            label={t("total")}
            value={cash(report.total)}
            hint={report.perDay == null ? t("noDays") : t("perDayShift", { day: cash(report.perDay), shift: report.perShift == null ? "—" : cash(report.perShift) })}
            tone={totalChange}
          />
          <Metric
            icon={Calendar}
            label={t("bestDay")}
            value={report.bestDay ? cash(report.bestDay.amount) : "—"}
            hint={report.bestRate ? t("bestRate", { day: dayText(report.bestRate.date, locale), rate: rate(report.bestRate.perHour) }) : t("noDays")}
          />
          <Metric icon={Copy} label={t("doubles")} value={String(report.doubles.days)} hint={t("inPeriod")} />
          <button
            type="button"
            onClick={() => report.latestOpenDate && showDay(report.latestOpenDate)}
            disabled={!report.latestOpenDate}
            className="col-span-2 h-full rounded-2xl border border-white/10 bg-[#141226] p-4 text-left disabled:cursor-default md:col-span-1"
          >
            <p className="flex items-center gap-2 text-xs font-medium text-violet-200/70">
              <Clock size={15} aria-hidden="true" />
              {t("stillOpen")}
            </p>
            <p className="mt-3 font-display text-2xl font-semibold text-white">
              {scheduled === 0 ? t("noShiftsPeriod") : report.openShifts === 0 ? t("allLogged") : report.openShifts}
            </p>
            <p className="mt-1 text-xs text-violet-200/55">
              {scheduled === 0 ? t("noShiftsPeriodHint") : report.openShifts === 0 ? t("allLoggedHint") : t("openHours", { hours: hoursText(report.openHours) })}
            </p>
          </button>
        </section>

        <section className="grid gap-3 lg:min-h-0 lg:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.72fr)] lg:grid-rows-1">
          <article className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#141226] p-4 lg:h-full">
            <div className="flex shrink-0 items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-white">
                <ChartColumn size={18} className="text-violet-300" aria-hidden="true" />
                {t("trend")}
              </h2>
              <p className="rounded-full border border-white/10 px-3 py-1 text-xs font-semibold text-violet-100">{t("chartTotal", { amount: cash(report.total) })}</p>
            </div>
            <div className="mt-3 flex h-48 gap-2 lg:h-auto lg:min-h-0 lg:flex-1">
              <div className="flex w-10 shrink-0 flex-col justify-between pb-4 text-right text-[10px] text-violet-200/40">
                {axis.map((tick) => (
                  <span key={tick}>{axisMoney(tick, locale)}</span>
                ))}
              </div>
              <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                <div className="relative min-h-0 flex-1">
                  <div className="absolute inset-0 flex flex-col justify-between">
                    {axis.map((tick) => (
                      <span key={tick} className="border-t border-white/10" />
                    ))}
                  </div>
                  <div className="absolute inset-0 flex items-end gap-px">
                    {report.buckets.map((bucket) => {
                      const height = bucket.amount <= 0 ? 0 : Math.max(4, (bucket.amount / chartMax) * 100);
                      return (
                        <button
                          key={bucket.key}
                          type="button"
                          title={`${bucketLabel(bucket.key, period, locale)} · ${cash(bucket.amount)} · ${rate(bucket.perHour)}`}
                          onClick={() => (bucket.key.length === 10 ? showDay(bucket.key) : setPeriodAndAnchor(bucket.key))}
                          className="group flex h-full min-w-0 flex-1 items-end"
                        >
                          <span className="block w-full rounded-t bg-gradient-to-t from-violet-700 to-violet-400 group-hover:from-violet-500 group-hover:to-violet-200" style={{ height: `${height}%` }} />
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="mt-1 flex shrink-0">
                  {report.buckets.map((bucket) => (
                    <span key={bucket.key} className="min-w-0 flex-1 truncate text-center text-[9px] text-violet-200/45">
                      {bucketTick(bucket.key, period, locale)}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </article>

          <article className="flex min-h-0 flex-col rounded-2xl border border-white/10 bg-[#141226] p-4 lg:h-full lg:overflow-hidden">
            <h2 className="flex shrink-0 items-center gap-2 font-display text-lg font-semibold text-white">
              <Calendar size={18} className="text-violet-300" aria-hidden="true" />
              {t("dailyEntry")}
            </h2>
            <div className="mt-4 flex shrink-0 items-center gap-2">
              <button type="button" aria-label={t("previousDay")} onClick={() => showDay(shiftDay(day, -1))} className="grid size-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-[#0c0a16] text-violet-50">
                <ChevronLeft size={16} />
              </button>
              <label className="relative flex h-10 min-w-0 flex-1 items-center justify-center rounded-xl border border-white/10 bg-[#0c0a16] px-3">
                <span className="pointer-events-none truncate text-sm font-semibold text-white">{dayHeading(day, locale)}</span>
                <Calendar size={14} className="pointer-events-none absolute right-3 text-violet-200" aria-hidden="true" />
                <input type="date" aria-label={dayHeading(day, locale)} value={day} onChange={(event) => event.target.value && showDay(event.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
              </label>
              <button type="button" aria-label={t("nextDay")} onClick={() => showDay(shiftDay(day, 1))} className="grid size-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-[#0c0a16] text-violet-50">
                <ChevronRight size={16} />
              </button>
            </div>
            {day !== today ? (
              <button type="button" onClick={() => showDay(today)} className="mt-2 shrink-0 text-xs font-semibold text-violet-200 underline-offset-2 hover:underline">
                {t("today")}
              </button>
            ) : null}
            {summary !== t("emptyDay") ? <p className="mt-2 shrink-0 text-xs text-violet-200/60">{summary}</p> : null}
            {error ? (
              <p role="alert" className="mt-3 shrink-0 rounded-xl border border-rose-300/40 bg-rose-500/15 px-3 py-2 text-sm text-rose-50">
                {error}
              </p>
            ) : null}
            <div className="mt-3 grid content-start gap-2 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
              {groups.length === 0 ? <p className="text-xs text-violet-200/60">{t("noShifts")}</p> : null}
              {groups.map((group) => {
                const linked = group.shifts.flatMap((shift) => resolved.filter((log) => log.shiftId === shift.id));
                const amount = linked.reduce((sum, log) => sum + log.amount, 0);
                const hours = linked.reduce((sum, log) => sum + tipHours(log.startMinutes, log.endMinutes), 0);
                return (
                  <div key={group.userId} className="grid gap-2">
                    {group.shifts.length > 1 || linked.length > 0 ? (
                      <div className="flex items-center justify-between gap-2">
                        {group.shifts.length > 1 ? <span className="rounded-full bg-violet-600/30 px-2 py-0.5 text-xs font-semibold text-violet-100">{t("double")}</span> : <span />}
                        {linked.length > 0 ? (
                          <p className="text-xs text-violet-100/80">
                            {cash(amount)}
                            {hours > 0 ? ` · ${rate(amount / hours)}` : ""}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                    {group.shifts.map((shift) => {
                      const key = `shift:${shift.id}`;
                      const existing = logs.find((log) => log.shiftId === shift.id) ?? null;
                      const value = drafts[key] ?? (existing ? formatTipAmount(existing.amount, locale) : "");
                      return (
                        <div key={shift.id} className="grid gap-2 rounded-xl bg-[#0c0a16] px-3 py-2">
                          <p className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-violet-100">
                            <KindPill kind={shift.kind} label={t(`kinds.${shift.kind}`)} />
                            <span>
                              {formatScheduleMinutes(shift.startMinutes)}–{formatScheduleMinutes(shift.endMinutes)}
                            </span>
                            <span className="text-violet-200/60">{hoursText(tipHours(shift.startMinutes, shift.endMinutes))}</span>
                          </p>
                          <span className="flex items-center gap-2">
                            <span className="relative min-w-0 flex-1">
                              <input
                                data-tip-amount=""
                                inputMode="decimal"
                                aria-label={t(`kinds.${shift.kind}`)}
                                value={value}
                                disabled={saving === key}
                                onChange={(event) => setDrafts((current) => ({ ...current, [key]: tipAmountDraft(event.target.value) }))}
                                onBlur={() => void commitShift(shift)}
                                onKeyDown={(event) => focusNextAmount(event)}
                                placeholder={t("amountPlaceholder")}
                                className="h-10 w-full rounded-xl border border-white/10 bg-[#141226] px-3 pr-7 text-right text-sm text-white outline-none focus:border-violet-400/60"
                              />
                              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-violet-200/70">$</span>
                            </span>
                            {existing ? (
                              <button type="button" aria-label={t("clear")} onClick={() => void removeLog(existing.id)} className="grid size-10 shrink-0 place-items-center rounded-xl text-violet-200 hover:bg-white/5">
                                <Trash2 size={16} />
                              </button>
                            ) : null}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
              {looseLogs.map((log) => {
                const targets = dayShifts.filter((shift) => shift.userId === log.userId && !logs.some((item) => item.shiftId === shift.id));
                return (
                  <div key={log.id} className="grid gap-2">
                    <div className="flex items-center gap-2 rounded-xl bg-[#0c0a16] px-3 py-2">
                      <span className={`size-2 shrink-0 rounded-full ${kindDot(log.kind ?? "unlinked")}`} />
                      <p className="min-w-0 flex-1 truncate text-sm text-violet-100">
                        {log.kind ? t(`kinds.${log.kind}`) : t("unlinked")}
                        {" · "}
                        {durationText(tipHours(log.startMinutes, log.endMinutes))}
                      </p>
                      <p className="shrink-0 text-sm font-semibold text-white">{cash(log.amount)}</p>
                      <button type="button" aria-label={t("clear")} onClick={() => void removeLog(log.id)} className="grid size-8 shrink-0 place-items-center rounded-lg text-violet-200 hover:bg-white/5">
                        <Trash2 size={15} />
                      </button>
                    </div>
                    {targets.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {targets.map((shift) => (
                          <Button key={shift.id} type="button" variant="ghost" disabled={saving === log.id} onClick={() => void moveLoose(log, shift)}>
                            {t("putOn", { shift: `${t(`kinds.${shift.kind}`)} ${formatScheduleMinutes(shift.startMinutes)}` })}
                          </Button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
            <div className="mt-3 grid shrink-0 gap-2">
              <div className="grid gap-2 sm:grid-cols-2">
                <select
                  aria-label={t("byKind")}
                  value={looseKind}
                  onChange={(event) => setLooseKind(event.target.value as ManualTipKind)}
                  className="h-11 rounded-xl border border-white/10 bg-[#0c0a16] px-3 text-sm text-white outline-none [color-scheme:dark]"
                >
                  {(["cash", "tournament", "other"] as const).map((kind) => (
                    <option key={kind} value={kind}>
                      {t(`kinds.${kind}`)}
                    </option>
                  ))}
                </select>
                <TimeField label={t("time")} value={looseTime} onChange={setLooseTime} hourLabel={t("hours")} minuteLabel={t("minutes")} className="h-11 rounded-xl" />
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                <span className="relative">
                  <input
                    inputMode="decimal"
                    aria-label={t("amount")}
                    value={looseAmount}
                    onChange={(event) => setLooseAmount(tipAmountDraft(event.target.value))}
                    onBlur={() => {
                      const amount = parseTipAmount(looseAmount);
                      if (amount != null) setLooseAmount(formatTipAmount(amount, locale));
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") void commitLoose();
                    }}
                    placeholder={t("amountPlaceholder")}
                    className="h-11 w-full rounded-xl border border-white/10 bg-[#0c0a16] px-3 pr-7 text-right text-sm text-white outline-none focus:border-violet-400/60"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-violet-200/70">$</span>
                </span>
                <button type="button" onClick={() => void commitLoose()} disabled={saving === "loose"} className="inline-flex h-11 items-center gap-1 rounded-xl bg-violet-600 px-3 text-sm font-semibold whitespace-nowrap text-white hover:bg-violet-500 disabled:opacity-50">
                  <Plus size={15} aria-hidden="true" />
                  {t("add")}
                </button>
              </div>
              <p className="text-xs text-violet-200/50">{t("timeHint")}</p>
            </div>
          </article>
        </section>

        <section className="grid gap-3 lg:min-h-0 lg:grid-cols-3 lg:grid-rows-1">
          <article className="flex min-h-0 flex-col rounded-2xl border border-white/10 bg-[#141226] p-4 lg:h-full lg:overflow-hidden">
            <h2 className="flex shrink-0 items-center gap-2 font-display text-lg font-semibold text-white">
              <Layers size={18} className="text-violet-300" aria-hidden="true" />
              {t("byKind")}
            </h2>
            <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
            {report.byKind.length === 0 ? <p className="mt-4 text-sm text-violet-100/70">{t("noTips")}</p> : null}
            {report.byKind.length > 0 ? (
              <table className="mt-4 w-full text-left text-sm">
                <thead className="text-xs text-violet-200/50">
                  <tr>
                    <th className="pb-2 font-medium">{t("colShift")}</th>
                    <th className="pb-2 font-medium">{t("colHours")}</th>
                    <th className="pb-2 font-medium">{t("colRate")}</th>
                    <th className="pb-2 text-right font-medium">{t("colTotal")}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.byKind.map((item) => (
                    <tr key={item.kind} className="border-t border-white/5">
                      <td className="py-2 pr-2 text-violet-50">
                        <span className="flex items-center gap-2">
                          <span className={`size-2 rounded-full ${kindDot(item.kind)}`} />
                          {item.kind === "unlinked" ? t("unlinked") : t(`kinds.${item.kind}`)}
                        </span>
                      </td>
                      <td className="py-2 pr-2 text-violet-100/80">{hoursText(item.hours)}</td>
                      <td className="py-2 pr-2 text-violet-100/80">{rate(item.perHour)}</td>
                      <td className="py-2 text-right font-semibold text-white">{cash(item.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            {report.unlinkedAmount > 0 ? <p className="mt-3 text-sm text-amber-100/90">{t("unlinkedNote", { amount: cash(report.unlinkedAmount) })}</p> : null}
            </div>
          </article>

          <article className="flex min-h-0 flex-col rounded-2xl border border-white/10 bg-[#141226] p-4 lg:h-full lg:overflow-hidden">
            <h2 className="flex shrink-0 items-center gap-2 font-display text-lg font-semibold text-white">
              <Calendar size={18} className="text-violet-300" aria-hidden="true" />
              {t("weekdays")}
            </h2>
            <div className="mt-4 grid gap-2 lg:min-h-0 lg:flex-1 lg:grid-rows-2 lg:overflow-y-auto">
              {[report.byWeekday.slice(0, 4), report.byWeekday.slice(4)].map((row) => (
                <div key={row[0]?.weekday} className="grid min-h-0 gap-2" style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}>
                  {row.map((item) => {
                    const hot = item.weekday === bestWeekday?.weekday;
                    return (
                      <div key={item.weekday} title={item.perHour == null ? undefined : rate(item.perHour)} className={hot ? "grid content-center rounded-xl bg-violet-600 px-1 py-3 text-center text-white lg:h-full" : "grid content-center rounded-xl bg-[#0c0a16] px-1 py-3 text-center lg:h-full"}>
                        <p className={hot ? "text-[11px] font-medium text-white/80" : "text-[11px] font-medium text-violet-200/55"}>{weekdayText(item.weekday, locale)}</p>
                        <p className="mt-1 text-xs font-semibold">{item.amount > 0 ? cash(item.amount) : "—"}</p>
                        {item.perHour != null ? <p className={hot ? "mt-0.5 text-[10px] text-white/75" : "mt-0.5 text-[10px] text-violet-200/50"}>{rate(item.perHour)}</p> : null}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </article>

          <article className="flex min-h-0 flex-col rounded-2xl border border-white/10 bg-[#141226] p-4 lg:h-full lg:overflow-hidden">
            <h2 className="flex shrink-0 items-center gap-2 font-display text-lg font-semibold text-white">
              <Copy size={18} className="text-violet-300" aria-hidden="true" />
              {t("doubles")}
            </h2>
            {report.doubles.days === 0 ? (
              <div className="flex flex-col items-center justify-center px-4 py-6 text-center lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
                <Dices size={42} className="text-violet-300/70" aria-hidden="true" />
                <p className="mt-3 text-sm text-violet-100/60">{t("noDoubles")}</p>
              </div>
            ) : (
              <div className="mt-4 grid min-h-0 flex-1 content-start gap-2 overflow-y-auto">
                <div className="rounded-xl bg-[#0c0a16] p-3">
                  <p className="text-xs font-semibold tracking-wide text-violet-200/60 uppercase">{t("earlier")}</p>
                  <p className="mt-1 font-display text-2xl font-semibold text-white">{rate(report.doubles.earlierPerHour)}</p>
                  <p className="text-sm text-violet-100/70">
                    {cash(report.doubles.earlierAmount)} · {hoursText(report.doubles.earlierHours)}
                  </p>
                </div>
                <div className="rounded-xl bg-[#0c0a16] p-3">
                  <p className="text-xs font-semibold tracking-wide text-violet-200/60 uppercase">{t("later")}</p>
                  <p className="mt-1 font-display text-2xl font-semibold text-white">{rate(report.doubles.laterPerHour)}</p>
                  <p className="text-sm text-violet-100/70">
                    {cash(report.doubles.laterAmount)} · {hoursText(report.doubles.laterHours)}
                  </p>
                </div>
                <p className="text-sm text-violet-100/70">{report.doubles.days === 1 ? t("oneDouble") : t("doubleDays", { count: report.doubles.days })}</p>
              </div>
            )}
          </article>
        </section>
      </div>
    </main>
  );

  function setPeriodAndAnchor(monthKey: string) {
    setPeriod("month");
    setAnchor(`${monthKey}-01`);
  }
}

function Metric({
  icon: Icon,
  label,
  value,
  hint,
  tone,
  emphasis = false,
}: {
  icon: typeof Coins;
  label: string;
  value: string;
  hint: string;
  tone?: number | null;
  emphasis?: boolean;
}) {
  return (
    <article className={emphasis ? "relative h-full overflow-hidden rounded-2xl bg-gradient-to-br from-violet-600 to-violet-800 p-4 text-white shadow-lg shadow-violet-950/40" : "h-full rounded-2xl border border-white/10 bg-[#141226] p-4"}>
      <p className={emphasis ? "flex items-center gap-2 text-xs font-medium text-white/80" : "flex items-center gap-2 text-xs font-medium text-violet-200/70"}>
        <Icon size={15} aria-hidden="true" />
        {label}
      </p>
      <p className="mt-3 font-display text-2xl font-semibold">{emphasis ? value : <span className="text-white">{value}</span>}</p>
      <p className={tone == null ? (emphasis ? "mt-1 text-xs text-white/75" : "mt-1 text-xs text-violet-200/55") : tone >= 0 ? "mt-1 text-xs text-emerald-200" : "mt-1 text-xs text-rose-200"}>{hint}</p>
      {emphasis ? (
        <span className="absolute right-4 bottom-4 flex h-8 items-end gap-1" aria-hidden="true">
          <span className="h-3 w-1 rounded-sm bg-white/60" />
          <span className="h-5 w-1 rounded-sm bg-white/75" />
          <span className="h-8 w-1 rounded-sm bg-white" />
        </span>
      ) : null}
    </article>
  );
}

function kindDot(kind: string) {
  if (kind === "tournament") return "bg-amber-400";
  if (kind === "cashier") return "bg-sky-400";
  if (kind === "other") return "bg-violet-300";
  if (kind === "unlinked") return "bg-white/40";
  return "bg-violet-500";
}

function KindPill({ kind, label }: { kind: TipKind; label: string }) {
  const tone =
    kind === "tournament"
      ? "bg-amber-500/20 text-amber-100"
      : kind === "cashier"
        ? "bg-sky-500/20 text-sky-100"
        : kind === "other"
          ? "bg-white/10 text-violet-50"
          : "bg-violet-500/20 text-violet-100";
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>{label}</span>;
}

function groupShifts(shifts: TipShift[]) {
  const groups: { userId: string; shifts: TipShift[] }[] = [];
  for (const shift of shifts) {
    const group = groups.find((item) => item.userId === shift.userId);
    if (group) group.shifts.push(shift);
    else groups.push({ userId: shift.userId, shifts: [shift] });
  }
  return groups.sort((a, b) => (a.shifts[0]?.startMinutes ?? 0) - (b.shifts[0]?.startMinutes ?? 0));
}

function upsert(logs: TipLog[], log: TipLog) {
  return [
    ...logs.filter((item) => item.id !== log.id && (log.shiftId == null || item.shiftId !== log.shiftId)),
    log,
  ];
}

function dropKey(drafts: Record<string, string>, key: string) {
  const next = { ...drafts };
  delete next[key];
  return next;
}

function change(current: number | null, previous: number | null) {
  if (current == null || previous == null || previous === 0) return null;
  return (current - previous) / previous;
}

function percent(value: number) {
  const rounded = Math.round(value * 100);
  return `${rounded > 0 ? "+" : ""}${rounded}%`;
}

function durationText(hours: number) {
  const total = Math.round(hours * 60);
  if (total <= 0) return "0 h";
  const wholeHours = Math.floor(total / 60);
  const minutes = total % 60;
  if (wholeHours === 0) return `${minutes} m`;
  if (minutes === 0) return `${wholeHours} h`;
  return `${wholeHours} h ${minutes} m`;
}

function hoursText(hours: number) {
  return durationText(hours);
}

function localToday() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function shiftDay(value: string, days: number) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days));
  return date.toISOString().slice(0, 10);
}

function utc(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
}

function dayText(iso: string, locale: string, withWeekday = false) {
  return new Intl.DateTimeFormat(locale, {
    weekday: withWeekday ? "short" : undefined,
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(utc(iso));
}

function weekdayText(index: number, locale: string) {
  return new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 5 + index)));
}

function periodLabel(period: TipPeriod, range: { start: string; end: string }, locale: string) {
  if (period === "year") return range.start.slice(0, 4);
  if (period === "month") {
    return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(utc(range.start));
  }
  return `${dayText(range.start, locale)} – ${dayText(range.end, locale)}`;
}

function bucketLabel(key: string, period: TipPeriod, locale: string) {
  if (period === "year") {
    return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(utc(`${key}-01`));
  }
  return dayText(key, locale, true);
}

function bucketTick(key: string, period: TipPeriod, locale: string) {
  if (period === "year") return new Intl.DateTimeFormat(locale, { month: "narrow", timeZone: "UTC" }).format(utc(`${key}-01`));
  return String(Number(key.slice(-2)));
}

function dayHeading(iso: string, locale: string) {
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(utc(iso));
}

function axisMoney(amount: number, locale: string) {
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(amount)} $`;
}

function niceMax(value: number) {
  if (value <= 0) return 25;
  const pow = 10 ** Math.floor(Math.log10(value));
  const step = pow / 4 || 1;
  return Math.max(step, Math.ceil(value / step) * step);
}

function focusNextAmount(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key !== "Enter") return;
  event.preventDefault();
  const inputs = [...document.querySelectorAll<HTMLInputElement>("[data-tip-amount]")];
  const next = inputs[inputs.indexOf(event.currentTarget) + 1];
  event.currentTarget.blur();
  next?.focus();
  next?.select();
}

function daySummary(
  day: string,
  shifts: TipShift[],
  logs: TipLog[],
  money: (amount: number) => string,
  t: (key: string, values?: Record<string, string | number>) => string,
  rate: (amount: number | null) => string,
) {
  const onDay = logs.filter((log) =>
    log.shiftId ? shifts.some((shift) => shift.id === log.shiftId) : log.workDate === day,
  );
  const linked = onDay.filter((log) => log.shiftId);
  const amount = onDay.reduce((sum, log) => sum + log.amount, 0);
  const timed = onDay.map((log) => {
    const shift = log.shiftId ? shifts.find((item) => item.id === log.shiftId) : null;
    const hours = tipHours(shift?.startMinutes ?? log.startMinutes, shift?.endMinutes ?? log.endMinutes);
    return { amount: log.amount, hours };
  });
  const hours = timed.reduce((sum, log) => sum + log.hours, 0);
  const timedAmount = timed.reduce((sum, log) => sum + (log.hours > 0 ? log.amount : 0), 0);
  if (shifts.length === 0 && amount === 0) return t("emptyDay");
  const shownRate = hours > 0 ? rate(timedAmount / hours) : "—";
  if (shifts.length === 0) return t("looseDay", { amount: money(amount), rate: shownRate });
  return t("dayLine", {
    amount: money(amount),
    rate: shownRate,
    logged: linked.length,
    total: shifts.length,
  });
}
