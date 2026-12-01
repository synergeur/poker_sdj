"use client";

import { BarChart3, Check, ChevronDown, ChevronLeft, ChevronRight, Gift, Hash, Pencil, PhoneCall, Plus, Save, Settings, Trash2, TrendingUp, Trophy, X } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";

import { TimeField } from "@/components/employees/time-field";
import { SwitchButton } from "@/components/employees/switch-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  addDays,
  bestHandCarry,
  bestHandPrize,
  CARD_RANKS,
  cardLabel,
  dayIsClosed,
  eachDay,
  HAND_RANKS,
  handCards,
  monthBounds,
  openQualifierDate,
  QUALIFYING_RANK,
  orderPromotionEntries,
  pricePromotion,
  promotionInsights,
  promotionStats,
  requirementFor,
  unpaidHands,
  validHand,
  winningHands,
  type PromotionDay,
  type PricedPromotionEntry,
  type PromotionEntryInput,
  type PromotionRecord,
  type Settle,
} from "@/lib/promotions/rules";
import type { PromotionError } from "@/lib/promotions/validation";
import { cn } from "@/lib/utils";
import {
  createPromotionAction,
  deletePromotionAction,
  deletePromotionEntryAction,
  savePromotionEntryAction,
  setPromotionDayAction,
} from "@/server/actions/promotions";

export type PromotionCopy = {
  headline: string;
  subtitle: string;
  newPromotion: string;
  emptyPromos: string;
  empty: string;
  createTitle: string;
  createHint: string;
  name: string;
  from: string;
  to: string;
  kind: string;
  instant: string;
  cumulative: string;
  besthand: string;
  instantHint: string;
  cumulativeHint: string;
  besthandHint: string;
  ruleBesthand: string;
  player: string;
  phone: string;
  table: string;
  seat: string;
  hand: string;
  paidTonight: string;
  callTomorrow: string;
  toCall: string;
  paidLater: string;
  markPaid: string;
  markCalled: string;
  called: string;
  wonOn: string;
  paidOn: string;
  note: string;
  endOfDay: string;
  nightOpen: string;
  nightClosed: string;
  closeFirst: string;
  pickedUp: string;
  stepLog: string;
  stepClose: string;
  stepChoose: string;
  stepPickup: string;
  dayClosed: string;
  noHands: string;
  leading: string;
  logged: string;
  winner: string;
  phoneNeeded: string;
  mainCard: string;
  secondCard: string;
  principalCard: string;
  kicker: string;
  hands: {
    royal: string;
    straightFlush: string;
    quads: string;
    fullHouse: string;
    flush: string;
    straight: string;
    trips: string;
    twoPair: string;
    pair: string;
    highCard: string;
  };
  call: string;
  nobodyWaiting: string;
  stillToPay: string;
  pickup: string;
  noQuads: string;
  prizeUp: string;
  nightsAdded: string;
  restartedAfter: string;
  dayStillOpen: string;
  pastLocked: string;
  dayTaken: string;
  lastWinner: string;
  prize: string;
  status: string;
  requirement: string;
  payout: string;
  addRequirement: string;
  opening: string;
  climbsBy: string;
  carriesOver: string;
  carriesOverHint: string;
  stays: string;
  yes: string;
  no: string;
  sameEveryDay: string;
  differentEachDay: string;
  save: string;
  cancel: string;
  add: string;
  edit: string;
  remove: string;
  date: string;
  time: string;
  comment: string;
  won: string;
  amount: string;
  hour: string;
  minute: string;
  current: string;
  totalPaid: string;
  hits: string;
  lastPayout: string;
  lastWon: string;
  climbed: string;
  todayRequirement: string;
  keyStats: string;
  settings: string;
  trends: string;
  highest: string;
  average: string;
  favorite: string;
  loggedDays: string;
  lines: string;
  perDay: string;
  closed: string;
  none: string;
  deletePromo: string;
  kept: string;
  confirmEntryTitle: string;
  confirmEntryBody: string;
  confirmPromoTitle: string;
  confirmPromoBody: string;
  previous: string;
  next: string;
  promotion: string;
  ruleInstant: string;
  ruleCumulative: string;
  errors: Record<PromotionError, string>;
};

type DraftRow = { key: string; label: string; payout: string; appliesOn: string | null };

export function PromotionsBoard({
  promotions: initialPromotions,
  entries: initialEntries,
  days: initialDays,
  locale,
  canStats,
  canBackEdit,
  copy,
}: {
  promotions: PromotionRecord[];
  entries: PromotionEntryInput[];
  days: PromotionDay[];
  locale: string;
  canStats: boolean;
  canBackEdit: boolean;
  copy: PromotionCopy;
}) {
  const today = useMemo(() => localToday(), []);
  const [promotions, setPromotions] = useState(initialPromotions);
  const [entries, setEntries] = useState(initialEntries);
  const [days, setDays] = useState(initialDays);
  const [logDay, setLogDay] = useState(today);
  const [selectedId, setSelectedId] = useState(() => initialId(initialPromotions, today));
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<PromotionEntryInput | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PromotionEntryInput | null>(null);
  const [pendingPromoDelete, setPendingPromoDelete] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const selected = promotions.find((promotion) => promotion.id === selectedId) ?? null;
  const index = promotions.findIndex((promotion) => promotion.id === selectedId);
  const viewedDay = selected ? clampDate(logDay, selected.startsOn, selected.endsOn) : today;
  const closed = selected?.kind === "besthand" ? dayIsClosed(days, entries, selected.id, viewedDay) : false;
  const rows = useMemo(
    () => (selected ? orderPromotionEntries(pricePromotion(selected, entries, { days, asOf: today })) : []),
    [selected, entries, days, today],
  );
  const dayRows = useMemo(
    () => (selected?.kind === "besthand" ? rows.filter((entry) => entry.date === viewedDay) : rows),
    [rows, selected, viewedDay],
  );
  const leaders = useMemo(() => new Set(winningHands(dayRows).map((entry) => entry.id)), [dayRows]);
  const stats = useMemo(() => (selected ? promotionStats(selected, entries, today, days) : null), [selected, entries, today, days]);
  const insights = useMemo(() => (selected ? promotionInsights(selected, entries, today, days) : null), [selected, entries, today, days]);
  const hasLog = selected ? entries.some((entry) => entry.promotionId === selected.id) : false;
  const waiting = useMemo(
    () =>
      unpaidHands(entries).flatMap((entry) => {
        const promotion = promotions.find((item) => item.id === entry.promotionId && item.kind === "besthand");
        if (!promotion) return [];
        const priced = pricePromotion(promotion, entries, { days, asOf: today }).find((item) => item.id === entry.id);
        return priced ? [{ entry: priced, promotion }] : [];
      }),
    [entries, promotions, days, today],
  );
  const carry = selected?.kind === "besthand" ? bestHandCarry(selected, entries, days, viewedDay) : null;
  const standing = carry?.prize ?? 0;
  const tomorrowPrize = selected?.kind === "besthand" && viewedDay < selected.endsOn ? bestHandPrize(selected, entries, days, addDays(viewedDay, 1), today) : null;
  const stalledNight = selected?.kind === "besthand" ? openQualifierDate(selected, entries, days, today) : null;
  const pastLocked = Boolean(selected) && viewedDay < today && !canBackEdit;

  function canRevise(date: string) {
    return canBackEdit || date >= today;
  }

  async function saveBestHand(entry: PromotionEntryInput, patch: { comment?: string; settle?: Settle | null; paidOn?: string | null }) {
    if (!canRevise(entry.date)) return;
    if (!entry.requirementId) return;
    if ((patch.settle === "call" || patch.settle === "called" || patch.settle === "settled") && !entry.playerPhone) {
      setError(copy.phoneNeeded);
      return;
    }
    const settle = patch.settle !== undefined ? patch.settle : entry.settle;
    const paidOn = patch.paidOn !== undefined ? patch.paidOn : entry.paidOn;
    setPayingId(entry.id);
    const result = await savePromotionEntryAction({
      id: entry.id,
      promotionId: entry.promotionId,
      date: entry.date,
      time: entry.time,
      requirementId: entry.requirementId,
      won: Boolean(paidOn),
      comment: patch.comment ?? entry.comment,
      kind: "besthand",
      playerName: entry.playerName,
      playerPhone: entry.playerPhone,
      tableLabel: entry.tableLabel,
      seat: entry.seat,
      hand: entry.hand,
      handRank: entry.handRank,
      handHigh: entry.handHigh,
      handLow: entry.handLow,
      settle: settle ?? "",
      paidOn: paidOn ?? "",
    });
    setPayingId(null);
    if (!result.ok) {
      setError(copy.errors[result.error]);
      return;
    }
    setEntries((current) => place(current, result.entry));
    setError("");
  }

  async function toggleDay(next: boolean) {
    if (!selected || pastLocked) return;
    const previous = days;
    setDays((current) => [
      ...current.filter((day) => !(day.promotionId === selected.id && day.date === viewedDay)),
      { promotionId: selected.id, date: viewedDay, closed: next },
    ]);
    const result = await setPromotionDayAction({ promotionId: selected.id, date: viewedDay, closed: next });
    if (!result.ok) {
      setDays(previous);
      setError(copy.errors[result.error]);
      return;
    }
    setDays((current) => [
      ...current.filter((day) => !(day.promotionId === result.day.promotionId && day.date === result.day.date)),
      result.day,
    ]);
    setError("");
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:gap-4 lg:overflow-hidden lg:p-4">
      <header className="flex shrink-0 flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
        <div className="flex items-center gap-3">
          <span className="hidden size-11 place-items-center rounded-2xl bg-violet-600 text-white shadow-md shadow-violet-950/50 lg:grid">
            <Gift size={20} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="font-display text-lg font-semibold text-white lg:text-xl">{copy.headline}</h1>
            <p className="hidden text-sm text-violet-100/60 lg:block">{copy.subtitle}</p>
          </div>
        </div>
        <div className="flex w-full flex-col gap-2 lg:w-auto lg:flex-row lg:flex-wrap lg:items-center lg:gap-3">
          {canBackEdit ? (
          <Button type="button" className="h-11 w-full rounded-full px-4 lg:h-10 lg:w-auto" onClick={() => setCreating(true)}>
            <Plus size={15} aria-hidden="true" />
            {copy.newPromotion}
          </Button>
          ) : null}
          {promotions.length > 0 ? (
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                className="size-11 shrink-0 rounded-full px-0 lg:size-10"
                aria-label={copy.previous}
                disabled={index < 0 || index >= promotions.length - 1}
                onClick={() => {
                  const next = promotions[index + 1];
                  if (next) setSelectedId(next.id);
                }}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </Button>
              <label className="relative min-w-0 flex-1 lg:flex-none">
                <span className="sr-only">{copy.promotion}</span>
                <select
                  value={selectedId ?? ""}
                  onChange={(event) => setSelectedId(event.target.value)}
                  className="h-11 w-full appearance-none rounded-full border border-white/10 bg-[#141226] py-2 pr-8 pl-4 text-sm font-semibold text-white outline-none [color-scheme:dark] focus:border-violet-400/60 lg:h-10 lg:max-w-64"
                >
                  {promotions.map((promotion) => (
                    <option key={promotion.id} value={promotion.id}>
                      {promotion.name}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                type="button"
                variant="ghost"
                className="size-11 shrink-0 rounded-full px-0 lg:size-10"
                aria-label={copy.next}
                disabled={index <= 0}
                onClick={() => {
                  const next = promotions[index - 1];
                  if (next) setSelectedId(next.id);
                }}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </Button>
            </div>
          ) : null}
          {selected ? <p className="text-sm text-violet-100/70 lg:shrink-0">{formatRange(selected.startsOn, selected.endsOn, locale)}</p> : null}
        </div>
      </header>

      {waiting.length > 0 ? (
        <section className="shrink-0 rounded-2xl border border-amber-300/30 bg-amber-400/10 p-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-amber-100">
            <PhoneCall size={15} aria-hidden="true" />
            {copy.stillToPay}
            <span className="tabular-nums">{waiting.length}</span>
          </h2>
          <ul className="mt-2 grid max-h-48 gap-2 overflow-y-auto">
            {waiting.map(({ entry, promotion }) => (
              <li key={entry.id} className="grid gap-2">
                <button
                  type="button"
                  className="min-w-0 text-left text-sm text-white"
                  onClick={() => {
                    setSelectedId(promotion.id);
                    setLogDay(entry.date);
                  }}
                >
                  <span className="block font-semibold">{entry.playerName}</span>
                  <span className="mt-0.5 block text-amber-100/80">
                    {entry.settle === "called" ? copy.pickup : copy.toCall} · {money(entry.amount, locale)} · {formatShort(entry.date, locale)}
                  </span>
                  <span className="mt-0.5 block text-amber-100/80">
                    {entry.hand}
                    {spot(entry) ? ` · ${spot(entry)}` : ""} · {promotion.name}
                  </span>
                </button>
                <a href={phoneHref(entry.playerPhone)} className="inline-flex min-h-11 items-center text-sm font-semibold text-amber-100 underline underline-offset-2">
                  {entry.playerPhone}
                </a>
                <FollowUpSwitches entry={entry} disabled={payingId === entry.id || !canRevise(entry.date)} copy={copy} today={today} onSave={(item, patch) => void saveBestHand(item, patch)} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {selected && stats ? (
        <div className="grid gap-3 lg:min-h-0 lg:flex-1 lg:gap-4 lg:overflow-hidden lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="flex min-w-0 flex-col gap-3 lg:min-h-0 lg:gap-4 lg:overflow-hidden">
            {selected.kind === "besthand" ? (
              <div className="flex shrink-0 flex-col gap-3 rounded-2xl border border-white/10 bg-[#141226] px-3 py-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:px-4">
                <div className="flex items-center gap-2">
                  <Button type="button" variant="ghost" className="size-11 shrink-0 rounded-full px-0 lg:size-10" aria-label={copy.previous} disabled={viewedDay <= selected.startsOn} onClick={() => setLogDay(addDays(viewedDay, -1))}>
                    <ChevronLeft size={16} aria-hidden="true" />
                  </Button>
                  <Input type="date" aria-label={copy.date} min={selected.startsOn} max={selected.endsOn} value={viewedDay} onChange={(event) => setLogDay(event.target.value)} className="h-11 min-w-0 flex-1 rounded-full [color-scheme:dark] lg:h-10 lg:w-40 lg:flex-none" />
                  <Button type="button" variant="ghost" className="size-11 shrink-0 rounded-full px-0 lg:size-10" aria-label={copy.next} disabled={viewedDay >= selected.endsOn} onClick={() => setLogDay(addDays(viewedDay, 1))}>
                    <ChevronRight size={16} aria-hidden="true" />
                  </Button>
                </div>
                <div className="min-w-0 lg:min-w-28">
                  <p className="text-xs text-violet-100/55">{copy.prize}</p>
                  <p className="font-display text-2xl font-semibold tabular-nums text-white lg:text-lg">{money(standing, locale)}</p>
                  {carry && selected.carryOver && carry.nights > 0 ? (
                    <p className="text-xs text-amber-100">
                      {money(carry.opening, locale)} + {money(carry.opening, locale)} × {carry.nights} {copy.nightsAdded}
                    </p>
                  ) : carry?.resetOn ? (
                    <p className="text-xs text-violet-100/55">
                      {copy.restartedAfter} {formatShort(carry.resetOn, locale)}
                    </p>
                  ) : null}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-pressed={closed}
                    aria-label={closed ? copy.nightClosed : copy.nightOpen}
                    disabled={pastLocked}
                    onClick={() => void toggleDay(!closed)}
                    className={cn("relative h-11 w-16 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-40", closed ? "bg-violet-600" : "bg-black ring-1 ring-inset ring-white/25")}
                  >
                    <span className={cn("absolute top-1 size-9 rounded-full bg-white transition", closed ? "left-6" : "left-1")} />
                  </button>
                  <span className="text-sm font-semibold text-white">{closed ? copy.nightClosed : copy.nightOpen}</span>
                </div>
              </div>
            ) : null}
            {pastLocked ? <p className="shrink-0 rounded-2xl border border-white/10 bg-[#141226] px-4 py-3 text-sm text-violet-100/70">{copy.pastLocked}</p> : null}
            {stalledNight ? (
              <p className="shrink-0 rounded-2xl border border-amber-300/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
                {copy.dayStillOpen} {formatShort(stalledNight, locale)}
              </p>
            ) : null}
            {selected.kind === "besthand" ? (
              <HighHandStep
                closed={closed}
                rows={dayRows}
                leaders={leaders}
                standing={standing}
                tomorrow={tomorrowPrize}
                carries={selected.carryOver}
                copy={copy}
                locale={locale}
                payingId={payingId}
                error={error}
                today={today}
                canBackEdit={canBackEdit}
                onSave={(entry, patch) => void saveBestHand(entry, patch)}
              />
            ) : null}
            {(selected.kind === "besthand" && closed) || pastLocked ? null : (
              <LogForm
                key={selected.kind === "besthand" ? `${selected.id}:${viewedDay}` : selected.id}
                promotion={selected}
                entries={entries}
                copy={copy}
                error={selected.kind === "besthand" ? "" : error}
                fixedDate={selected.kind === "besthand" ? viewedDay : undefined}
                earliest={canBackEdit ? selected.startsOn : today > selected.startsOn ? today : selected.startsOn}
                onError={setError}
                onSaved={(entry) => {
                  setEntries((current) => place(current, entry));
                  setError("");
                }}
              />
            )}
            {stats.kind === "besthand" || !canStats ? null : (
            <div className="grid shrink-0 grid-cols-2 gap-3 xl:grid-cols-4">
              {stats.kind === "instant" ? (
                <>
                  <Metric label={copy.totalPaid} value={money(stats.totalPaid, locale)} highlight />
                  <Metric label={copy.hits} value={String(stats.hits)} />
                  <Metric label={copy.lastPayout} value={stats.lastPayout === null ? copy.none : money(stats.lastPayout, locale)} />
                </>
              ) : (
                <>
                  <Metric label={copy.current} value={stats.current === null ? copy.closed : money(stats.current, locale)} highlight />
                  <Metric label={copy.perDay} value={money(stats.climb, locale)} />
                  <Metric label={copy.lastWon} value={stats.lastWon === null ? copy.none : money(stats.lastWon, locale)} />
                  <Metric label={copy.climbed} value={String(stats.climbedDays)} />
                </>
              )}
            </div>
            )}
            <section className="flex flex-col rounded-2xl border border-white/10 bg-[#141226] lg:min-h-0 lg:flex-1 lg:overflow-hidden">
              <div className="lg:min-h-0 lg:flex-1 lg:overflow-auto lg:overscroll-contain">
                {dayRows.length === 0 ? (
                  <p className="px-4 py-6 text-sm text-violet-100/70">{selected.kind === "besthand" ? copy.noHands : copy.empty}</p>
                ) : selected.kind === "besthand" ? (
                  <>
                  <ul className="grid gap-2 p-3 lg:hidden">
                    {dayRows.map((entry) => {
                      const leader = leaders.has(entry.id) && (entry.handRank ?? 0) >= QUALIFYING_RANK;
                      return (
                        <li key={entry.id} className={cn("rounded-xl border p-3", leader ? "border-violet-300/30 bg-violet-400/10" : "border-white/10")}>
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-white">{entry.playerName}</p>
                              <p className="text-sm text-violet-100/70">{entry.time}</p>
                            </div>
                            <p className="shrink-0 text-right text-sm font-semibold text-white">{handStatus(entry, leader, closed, copy, locale)}</p>
                          </div>
                          <p className="mt-2 text-sm text-violet-100/80">{entry.hand}</p>
                          {leader ? <p className="mt-1 text-xs font-semibold text-violet-100">{closed ? copy.winner : copy.leading}</p> : null}
                          <p className="mt-2 text-sm text-violet-100/70">
                            {copy.table} {entry.tableLabel || copy.none} · {copy.seat} {entry.seat || copy.none}
                          </p>
                          {entry.playerPhone ? (
                            <a href={phoneHref(entry.playerPhone)} className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-violet-100 underline underline-offset-2">
                              {entry.playerPhone}
                            </a>
                          ) : (
                            <p className="mt-2 text-sm text-violet-100/45">{copy.none}</p>
                          )}
                          {canRevise(entry.date) ? (
                            <div className="mt-3 grid grid-cols-2 gap-2">
                              <Button type="button" variant="ghost" className="h-11 rounded-full" onClick={() => setEditing(entry)}>
                                <Pencil size={14} aria-hidden="true" />
                                {copy.edit}
                              </Button>
                              <Button type="button" variant="ghost" className="h-11 rounded-full text-rose-100" onClick={() => setPendingDelete(entry)}>
                                <Trash2 size={14} aria-hidden="true" />
                                {copy.remove}
                              </Button>
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                  <table className="hidden w-full min-w-[720px] border-separate border-spacing-0 text-sm lg:table">
                    <thead className="sticky top-0 z-10 bg-[#141226] text-left text-xs text-violet-100/55">
                      <tr>
                        <th className="px-4 py-3 font-medium">{copy.time}</th>
                        <th className="px-3 py-3 font-medium">{copy.player}</th>
                        <th className="px-3 py-3 font-medium">{copy.table}</th>
                        <th className="px-3 py-3 font-medium">{copy.seat}</th>
                        <th className="px-3 py-3 font-medium">{copy.phone}</th>
                        <th className="px-3 py-3 font-medium">{copy.hand}</th>
                        <th className="px-3 py-3 font-medium">{copy.status}</th>
                        <th className="px-4 py-3" />
                      </tr>
                    </thead>
                    <tbody>
                      {dayRows.map((entry) => {
                        const leader = leaders.has(entry.id) && (entry.handRank ?? 0) >= QUALIFYING_RANK;
                        return (
                        <tr key={entry.id} className={leader ? "bg-violet-400/10" : undefined}>
                          <td className="border-t border-white/5 px-4 py-3 tabular-nums text-white">{entry.time}</td>
                          <td className="border-t border-white/5 px-3 py-3 font-semibold text-white">{entry.playerName}</td>
                          <td className="border-t border-white/5 px-3 py-3 text-violet-100/80">{entry.tableLabel || copy.none}</td>
                          <td className="border-t border-white/5 px-3 py-3 text-violet-100/80">{entry.seat || copy.none}</td>
                          <td className="border-t border-white/5 px-3 py-3 text-violet-100/80">
                            {entry.playerPhone ? <a href={phoneHref(entry.playerPhone)} className="underline-offset-2 hover:underline">{entry.playerPhone}</a> : copy.none}
                          </td>
                          <td className="max-w-48 border-t border-white/5 px-3 py-3 text-violet-100/80">
                            <span className="block truncate">{entry.hand}</span>
                            {leader ? <span className="mt-1 block text-xs font-semibold text-violet-100">{closed ? copy.winner : copy.leading}</span> : null}
                          </td>
                          <td className="border-t border-white/5 px-3 py-3 text-violet-100/80">{handStatus(entry, leader, closed, copy, locale)}</td>
                          <td className="border-t border-white/5 px-4 py-3">
                            {canRevise(entry.date) ? (
                              <div className="flex justify-end gap-2">
                                <Button type="button" variant="ghost" className="rounded-full" onClick={() => setEditing(entry)}>
                                  <Pencil size={14} aria-hidden="true" />
                                  {copy.edit}
                                </Button>
                                <Button type="button" variant="ghost" className="rounded-full text-rose-100" onClick={() => setPendingDelete(entry)}>
                                  <Trash2 size={14} aria-hidden="true" />
                                  {copy.remove}
                                </Button>
                              </div>
                            ) : null}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  </>
                ) : (
                  <>
                  <ul className="grid gap-2 p-3 lg:hidden">
                    {rows.map((entry) => (
                      <li key={entry.id} className="rounded-xl border border-white/10 p-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-semibold text-white">{formatDate(entry.date, locale)}</p>
                            <p className="text-sm text-violet-100/70">{entry.time} · {entry.requirement || copy.none}</p>
                          </div>
                          <p className="shrink-0 font-display text-lg font-semibold tabular-nums text-white">{money(entry.amount, locale)}</p>
                        </div>
                        {entry.comment ? <p className="mt-2 text-sm text-violet-100/70">{entry.comment}</p> : null}
                        {selected.kind === "cumulative" ? (
                          <p className="mt-2 text-sm text-violet-100/70">{entry.won ? copy.won : copy.none}</p>
                        ) : null}
                        {canRevise(entry.date) ? (
                          <div className="mt-3 grid grid-cols-2 gap-2">
                            <Button type="button" variant="ghost" className="h-11 rounded-full" onClick={() => setEditing(entry)}>
                              <Pencil size={14} aria-hidden="true" />
                              {copy.edit}
                            </Button>
                            <Button type="button" variant="ghost" className="h-11 rounded-full text-rose-100" onClick={() => setPendingDelete(entry)}>
                              <Trash2 size={14} aria-hidden="true" />
                              {copy.remove}
                            </Button>
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  <table className="hidden w-full min-w-[760px] border-separate border-spacing-0 text-sm lg:table">
                    <thead className="sticky top-0 z-10 bg-[#141226] text-left text-xs text-violet-100/55">
                      <tr>
                        <th className="px-4 py-3 font-medium">{copy.date}</th>
                        <th className="px-3 py-3 font-medium">{copy.time}</th>
                        <th className="px-3 py-3 font-medium">{copy.requirement}</th>
                        <th className="px-3 py-3 font-medium">{copy.amount}</th>
                        <th className="px-3 py-3 font-medium">{copy.comment}</th>
                        {selected.kind === "cumulative" ? <th className="px-3 py-3 font-medium">{copy.won}</th> : null}
                        <th className="px-4 py-3" />
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((entry) => (
                        <tr key={entry.id}>
                          <td className="border-t border-white/5 px-4 py-3 text-white">{formatDate(entry.date, locale)}</td>
                          <td className="border-t border-white/5 px-3 py-3 tabular-nums text-white">{entry.time}</td>
                          <td className="border-t border-white/5 px-3 py-3 text-violet-100/80">{entry.requirement || copy.none}</td>
                          <td className="border-t border-white/5 px-3 py-3 font-semibold tabular-nums text-white">{money(entry.amount, locale)}</td>
                          <td className="max-w-48 truncate border-t border-white/5 px-3 py-3 text-violet-100/70">{entry.comment || copy.none}</td>
                          {selected.kind === "cumulative" ? (
                            <td className="border-t border-white/5 px-3 py-3">
                              <span
                                className={cn(
                                  "grid size-7 place-items-center rounded-full border",
                                  entry.won ? "border-emerald-300/40 text-emerald-300" : "border-white/15 text-violet-200/45",
                                )}
                              >
                                {entry.won ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
                                <span className="sr-only">{entry.won ? copy.won : copy.none}</span>
                              </span>
                            </td>
                          ) : null}
                          <td className="border-t border-white/5 px-4 py-3">
                            {canRevise(entry.date) ? (
                              <div className="flex justify-end gap-2">
                                <Button type="button" variant="ghost" className="rounded-full" onClick={() => setEditing(entry)}>
                                  <Pencil size={14} aria-hidden="true" />
                                  {copy.edit}
                                </Button>
                                <Button type="button" variant="ghost" className="rounded-full text-rose-100" onClick={() => setPendingDelete(entry)}>
                                  <Trash2 size={14} aria-hidden="true" />
                                  {copy.remove}
                                </Button>
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </>
                )}
              </div>
            </section>
          </div>
          <aside className="flex flex-col gap-3 lg:min-h-0 lg:gap-4 lg:overflow-y-auto lg:overscroll-contain">
            {selected.kind === "besthand" ? (
              <section className="hidden rounded-2xl border border-amber-300/25 bg-[#141226] p-4 lg:block">
                <h2 className="flex items-center gap-2 font-display text-base font-semibold text-white">
                  <PhoneCall size={16} className="text-amber-200" aria-hidden="true" />
                  {copy.stillToPay}
                </h2>
                {waiting.filter((item) => item.promotion.id === selected.id).length === 0 ? (
                  <p className="mt-2 text-sm text-violet-100/60">{copy.nobodyWaiting}</p>
                ) : (
                  <ul className="mt-2 grid gap-3">
                    {waiting
                      .filter((item) => item.promotion.id === selected.id)
                      .map(({ entry }) => (
                        <li key={entry.id} className={cn("rounded-xl border p-3", entry.settle === "called" ? "border-sky-300/20 bg-sky-400/10" : "border-amber-300/20 bg-amber-400/10")}>
                          <p className="font-semibold text-white">{entry.playerName}</p>
                          <p className="mt-1 text-sm text-amber-100/80">
                            {entry.settle === "called" ? copy.pickup : copy.toCall} · {money(entry.amount, locale)}
                          </p>
                          <p className="mt-1 text-sm text-violet-100/70">
                            {entry.hand}{spot(entry) ? ` · ${spot(entry)}` : ""} · {formatShort(entry.date, locale)}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <a href={phoneHref(entry.playerPhone)} className="text-sm font-semibold text-amber-100 underline-offset-2 hover:underline">
                              {entry.playerPhone}
                            </a>
                            <FollowUpSwitches entry={entry} disabled={payingId === entry.id || !canRevise(entry.date)} copy={copy} today={today} onSave={(item, patch) => void saveBestHand(item, patch)} />
                          </div>
                        </li>
                      ))}
                  </ul>
                )}
              </section>
            ) : null}
            {canStats && insights ? (
              <>
                <section className="rounded-2xl border border-white/10 bg-[#141226] p-4">
                  <h2 className="flex items-center gap-2 font-display text-base font-semibold text-white">
                    <BarChart3 size={16} className="text-violet-300" aria-hidden="true" />
                    {copy.keyStats}
                  </h2>
                  <dl className="mt-2">
                    {stats?.kind === "besthand" ? (
                      <>
                        <KeyStat icon={PhoneCall} label={copy.stillToPay} value={String(stats.unpaid)} />
                        <KeyStat icon={PhoneCall} label={copy.toCall} value={String(stats.toCall)} />
                        <KeyStat icon={Check} label={copy.pickup} value={String(stats.called)} />
                        <KeyStat icon={Check} label={copy.paidTonight} value={String(stats.paidTonight)} />
                        <KeyStat icon={PhoneCall} label={copy.paidLater} value={String(stats.paidLater)} />
                        <KeyStat
                          icon={Trophy}
                          label={copy.lastWinner}
                          value={stats.lastPlayer ? `${stats.lastPlayer}${stats.lastDate ? ` · ${formatShort(stats.lastDate, locale)}` : ""}` : copy.none}
                        />
                        <KeyStat icon={Gift} label={copy.hand} value={stats.lastHand ?? copy.none} />
                        <KeyStat icon={Hash} label={copy.prize} value={money(stats.prize, locale)} />
                      </>
                    ) : (
                      <>
                        <KeyStat
                          icon={Trophy}
                          label={copy.highest}
                          value={insights.highest ? `${formatDate(insights.highest.date, locale)} · ${money(insights.highest.amount, locale)}` : copy.none}
                        />
                        <KeyStat
                          icon={Trophy}
                          label={selected.kind === "instant" ? copy.lastPayout : copy.lastWon}
                          value={insights.last ? `${formatDate(insights.last.date, locale)} · ${money(insights.last.amount, locale)}` : copy.none}
                        />
                        <KeyStat icon={Hash} label={selected.kind === "instant" ? copy.hits : copy.won} value={String(insights.wins)} />
                        <KeyStat icon={BarChart3} label={copy.average} value={insights.average === null ? copy.none : money(insights.average, locale)} />
                        <KeyStat
                          icon={Gift}
                          label={copy.favorite}
                          value={insights.favorite ? `${insights.favorite.label} · ${insights.favorite.count}` : copy.none}
                        />
                        {stats?.kind === "cumulative" ? (
                          <KeyStat icon={TrendingUp} label={copy.todayRequirement} value={stats.todayRequirement ?? copy.none} />
                        ) : null}
                      </>
                    )}
                  </dl>
                </section>
                <section className="rounded-2xl border border-white/10 bg-[#141226] p-4">
                  <h2 className="flex items-center gap-2 font-display text-base font-semibold text-white">
                    <TrendingUp size={16} className="text-violet-300" aria-hidden="true" />
                    {copy.trends}
                  </h2>
                  <TrendChart points={insights.trend} locale={locale} />
                </section>
                <div className="grid grid-cols-3 gap-2">
                  <Mini label={copy.totalPaid} value={money(insights.totalPaid, locale)} />
                  <Mini
                    label={stats?.kind === "besthand" ? copy.toCall : copy.lines}
                    value={stats?.kind === "besthand" ? String(stats.toCall) : String(insights.lines)}
                  />
                  <Mini label={copy.loggedDays} value={String(insights.loggedDays)} />
                </div>
              </>
            ) : null}
            <section className="rounded-2xl border border-white/10 bg-[#141226] p-4">
              <button
                type="button"
                aria-expanded={settingsOpen}
                onClick={() => setSettingsOpen((open) => !open)}
                className="flex w-full items-center justify-between gap-3 text-left"
              >
                <span className="flex items-center gap-2 font-display text-base font-semibold text-white">
                  <Settings size={16} className="text-violet-300" aria-hidden="true" />
                  {copy.settings}
                </span>
                <ChevronDown size={16} className={cn("text-violet-200 transition", settingsOpen && "rotate-180")} aria-hidden="true" />
              </button>
              {settingsOpen ? (
                <div className="mt-3">
                  <p className="text-sm text-violet-100/60">
                    {selected.kind === "instant" ? copy.ruleInstant : selected.kind === "besthand" ? copy.ruleBesthand : copy.ruleCumulative}
                  </p>
                  <dl className="mt-3">
                    <Stat
                      label={copy.kind}
                      value={selected.kind === "instant" ? copy.instant : selected.kind === "besthand" ? copy.besthand : copy.cumulative}
                    />
                    <Stat label={copy.from} value={formatDate(selected.startsOn, locale)} />
                    <Stat label={copy.to} value={formatDate(selected.endsOn, locale)} />
                    {stats?.kind === "besthand" ? (
                      <>
                        <Stat label={copy.opening} value={money(stats.opening, locale)} />
                        <Stat label={copy.carriesOver} value={selected.carryOver ? copy.yes : copy.no} />
                        <Stat label={copy.prize} value={money(stats.prize, locale)} />
                      </>
                    ) : null}
                    {stats?.kind === "cumulative" ? (
                      <>
                        <Stat label={copy.opening} value={money(stats.opening, locale)} />
                        <Stat label={copy.climbsBy} value={money(stats.climb, locale)} />
                        <Stat label={copy.requirement} value={selected.climbMode === "daily" ? copy.differentEachDay : copy.sameEveryDay} />
                      </>
                    ) : null}
                  </dl>
                  <ul className="mt-3 grid max-h-64 gap-2 overflow-y-auto">
                    {selected.requirements.map((requirement) => (
                      <li key={requirement.id} className="flex items-center justify-between gap-3 text-sm">
                        <span className="min-w-0 truncate text-violet-100/75">
                          {requirement.appliesOn ? `${formatShort(requirement.appliesOn, locale)} · ` : ""}
                          {requirement.label}
                        </span>
                        {requirement.payout !== null ? (
                          <span className="shrink-0 font-semibold tabular-nums text-white">{money(requirement.payout, locale)}</span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  {hasLog ? (
                    <p className="mt-4 text-sm text-violet-100/60">{copy.kept}</p>
                  ) : canBackEdit ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="mt-4 rounded-full text-rose-100"
                      onClick={() => setPendingPromoDelete(true)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      {copy.deletePromo}
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </section>
          </aside>
        </div>
      ) : (
        <section className="rounded-2xl border border-white/10 bg-[#141226] p-6">
          <p className="max-w-xl text-sm text-violet-100/75">{copy.emptyPromos}</p>
        </section>
      )}

      {creating ? (
        <CreateDialog
          today={today}
          locale={locale}
          copy={copy}
          onClose={() => setCreating(false)}
          onCreated={(promotion) => {
            setPromotions((current) => [promotion, ...current].sort((left, right) => right.startsOn.localeCompare(left.startsOn) || left.name.localeCompare(right.name)));
            setSelectedId(promotion.id);
            setCreating(false);
          }}
        />
      ) : null}
      {editing && selected ? (
        <EntryDialog
          promotion={selected}
          entry={editing}
          entries={entries}
          earliest={canBackEdit ? selected.startsOn : today}
          copy={copy}
          onClose={() => setEditing(null)}
          onSaved={(entry) => {
            setEntries((current) => place(current, entry));
            setEditing(null);
          }}
        />
      ) : null}
      {pendingDelete ? (
        <ConfirmDialog
          title={copy.confirmEntryTitle}
          body={copy.confirmEntryBody}
          confirmLabel={copy.remove}
          cancelLabel={copy.cancel}
          onClose={() => setPendingDelete(null)}
          onConfirm={() => {
            const entry = pendingDelete;
            setPendingDelete(null);
            setEntries((current) => current.filter((item) => item.id !== entry.id));
            void deletePromotionEntryAction(entry.id).then((result) => {
              if (!result.ok) setEntries((current) => place(current, entry));
            });
          }}
        />
      ) : null}
      {pendingPromoDelete && selected ? (
        <ConfirmDialog
          title={copy.confirmPromoTitle}
          body={copy.confirmPromoBody}
          confirmLabel={copy.deletePromo}
          cancelLabel={copy.cancel}
          onClose={() => setPendingPromoDelete(false)}
          onConfirm={() => {
            const promotion = selected;
            setPendingPromoDelete(false);
            setPromotions((current) => current.filter((item) => item.id !== promotion.id));
            setEntries((current) => current.filter((item) => item.promotionId !== promotion.id));
            setSelectedId((current) => {
              const rest = promotions.filter((item) => item.id !== promotion.id);
              return rest.find((item) => item.startsOn <= today && today <= item.endsOn)?.id ?? rest[0]?.id ?? null;
            });
            void deletePromotionAction(promotion.id).then((result) => {
              if (!result.ok) {
                setPromotions((current) => [promotion, ...current]);
                setEntries((current) => [...current, ...entries.filter((item) => item.promotionId === promotion.id)]);
                setSelectedId(promotion.id);
                setError(copy.errors[result.error]);
              }
            });
          }}
        />
      ) : null}
    </div>
  );
}

function LogForm({
  promotion,
  entries,
  copy,
  error,
  fixedDate,
  earliest,
  onError,
  onSaved,
}: {
  promotion: PromotionRecord;
  entries: PromotionEntryInput[];
  copy: PromotionCopy;
  error: string;
  fixedDate?: string;
  earliest: string;
  onError: (value: string) => void;
  onSaved: (entry: PromotionEntryInput) => void;
}) {
  const draft = useMemo(() => nowDraft(), []);
  const [date, setDate] = useState(fixedDate ?? (inside(promotion, draft.date) ? draft.date : promotion.startsOn));
  const [time, setTime] = useState(draft.time);
  const [requirementId, setRequirementId] = useState(requirementIdFor(promotion, inside(promotion, draft.date) ? draft.date : promotion.startsOn, ""));
  const [won, setWon] = useState(false);
  const [playerName, setPlayerName] = useState("");
  const [playerPhone, setPlayerPhone] = useState("");
  const [tableLabel, setTableLabel] = useState("");
  const [seat, setSeat] = useState("");
  const [hand, setHand] = useState("");
  const [handRank, setHandRank] = useState<number | null>(null);
  const [handHigh, setHandHigh] = useState<number | null>(null);
  const [handLow, setHandLow] = useState<number | null>(null);
  const [settle, setSettle] = useState<"" | "tonight" | "call">("");
  const [comment, setComment] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const nextDate = inside(promotion, date) ? date : promotion.startsOn;
    if (nextDate !== date) setDate(nextDate);
    setRequirementId((current) => requirementIdFor(promotion, nextDate, current));
  }, [promotion, date]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    const result = await savePromotionEntryAction({
      id: null,
      promotionId: promotion.id,
      date,
      time,
      requirementId,
      won: promotion.kind === "instant" ? true : won,
      comment,
      kind: promotion.kind,
      playerName,
      playerPhone,
      tableLabel,
      seat,
      hand: promotion.kind === "besthand" ? handText(handRank, handHigh, handLow, copy) : hand,
      handRank,
      handHigh,
      handLow,
      settle: promotion.kind === "besthand" ? "" : settle,
      paidOn: "",
    });
    setPending(false);
    if (!result.ok) {
      onError(copy.errors[result.error]);
      return;
    }
    onSaved(result.entry);
    setComment("");
    setWon(false);
    setPlayerName("");
    setPlayerPhone("");
    setTableLabel("");
    setSeat("");
    setHand("");
    setHandRank(null);
    setHandHigh(null);
    setHandLow(null);
    setSettle("");
  }

  const standing = promotion.kind === "cumulative" ? requirementFor(promotion, date) : null;

  return (
    <section className="shrink-0 rounded-2xl border border-white/10 bg-[#141226] p-4">
      <h2 className="flex items-center gap-2 font-display text-base font-semibold text-white">
        <span className="grid size-7 place-items-center rounded-full bg-white/5 text-violet-200">
          <Plus size={15} aria-hidden="true" />
        </span>
        {copy.add}
      </h2>
      <form onSubmit={(event) => void submit(event)} className="mt-3">
        <div className="grid grid-cols-2 items-end gap-3 lg:flex lg:flex-wrap">
          {fixedDate ? null : (
            <Field label={copy.date} className="col-span-2 min-w-0 lg:w-40">
              <Input
                type="date"
                required
                min={earliest > promotion.startsOn ? earliest : promotion.startsOn}
                max={promotion.endsOn}
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="h-11 rounded-full [color-scheme:dark] lg:h-10"
              />
            </Field>
          )}
          <Field label={copy.time} className="col-span-2 min-w-0 lg:w-32">
            <TimeField label={copy.time} value={time} onChange={setTime} hourLabel={copy.hour} minuteLabel={copy.minute} className="h-11 rounded-full lg:h-10" />
          </Field>
          {promotion.kind === "besthand" ? (
            <>
              <Field label={copy.player} className="col-span-2 min-w-0 lg:min-w-36 lg:flex-1">
                <Input required value={playerName} onChange={(event) => setPlayerName(event.target.value)} className="h-11 rounded-full lg:h-10" />
              </Field>
              <Field label={copy.phone} className="col-span-2 min-w-0 lg:min-w-36 lg:flex-1">
                <Input type="tel" value={playerPhone} onChange={(event) => setPlayerPhone(event.target.value)} className="h-11 rounded-full lg:h-10" />
              </Field>
              <Field label={copy.table} className="min-w-0 lg:w-24">
                <Input value={tableLabel} onChange={(event) => setTableLabel(event.target.value)} className="h-11 rounded-full lg:h-10" />
              </Field>
              <Field label={copy.seat} className="min-w-0 lg:w-24">
                <Input value={seat} onChange={(event) => setSeat(event.target.value)} className="h-11 rounded-full lg:h-10" />
              </Field>
              <HandPicker rank={handRank} high={handHigh} low={handLow} copy={copy} onRank={setHandRank} onHigh={setHandHigh} onLow={setHandLow} />
            </>
          ) : promotion.kind === "instant" ? (
            <Field label={copy.requirement} className="col-span-2 min-w-0 lg:min-w-44 lg:flex-1">
              <select
                required
                value={requirementId}
                onChange={(event) => setRequirementId(event.target.value)}
                className="h-11 w-full rounded-full border border-white/10 bg-[#0c0a16] px-3 text-sm text-white outline-none [color-scheme:dark] lg:h-10"
              >
                {promotion.requirements.map((requirement) => (
                  <option key={requirement.id} value={requirement.id}>
                    {requirement.label}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <Field label={copy.requirement} className="col-span-2 min-w-0 lg:min-w-44 lg:flex-1">
              <p className="flex h-11 items-center rounded-full border border-white/10 px-3 text-sm text-white lg:h-10">{standing?.label || copy.none}</p>
            </Field>
          )}
          <Field label={copy.comment} className="col-span-2 min-w-0 lg:min-w-40 lg:flex-1">
            <Input value={comment} onChange={(event) => setComment(event.target.value)} className="h-11 rounded-full lg:h-10" />
          </Field>
          {promotion.kind === "cumulative" ? (
            <SwitchButton pressed={won} onPressedChange={setWon} className="col-span-2 h-11 rounded-full px-4 lg:h-10">
              {copy.won}
            </SwitchButton>
          ) : null}
          <Button type="submit" disabled={pending || !requirementId || (promotion.kind === "besthand" && (handRank === null || !validHand(handRank, handHigh, handLow)))} className="col-span-2 h-11 rounded-full px-4 lg:h-10 lg:w-auto">
            <Save size={15} aria-hidden="true" />
            {copy.save}
          </Button>
        </div>
        {error ? <p className="mt-2 text-sm text-rose-200">{error}</p> : null}
      </form>
    </section>
  );
}

function CreateDialog({
  today,
  locale,
  copy,
  onClose,
  onCreated,
}: {
  today: string;
  locale: string;
  copy: PromotionCopy;
  onClose: () => void;
  onCreated: (promotion: PromotionRecord) => void;
}) {
  const bounds = monthBounds(today);
  const [name, setName] = useState("");
  const [startsOn, setStartsOn] = useState(bounds.start);
  const [endsOn, setEndsOn] = useState(bounds.end);
  const [kind, setKind] = useState<"instant" | "cumulative" | "besthand">("instant");
  const [climbMode, setClimbMode] = useState<"steady" | "daily">("steady");
  const [startAmount, setStartAmount] = useState("300");
  const [climbAmount, setClimbAmount] = useState("50");
  const [carryOver, setCarryOver] = useState(true);
  const [rows, setRows] = useState<DraftRow[]>([{ key: "instant-1", label: "", payout: "", appliesOn: null }]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function chooseKind(next: "instant" | "cumulative" | "besthand") {
    setKind(next);
    if (next === "cumulative") setRows(climbMode === "daily" ? dailyRows(startsOn, endsOn, []) : [{ key: "steady", label: "", payout: "", appliesOn: null }]);
    else setRows([{ key: next, label: "", payout: "", appliesOn: null }]);
  }

  function chooseMode(next: "steady" | "daily") {
    setClimbMode(next);
    setRows(next === "daily" ? dailyRows(startsOn, endsOn, rows) : [{ key: "steady", label: rows[0]?.label ?? "", payout: "", appliesOn: null }]);
  }

  function changeDates(start: string, end: string) {
    setStartsOn(start);
    setEndsOn(end);
    if (kind === "cumulative" && climbMode === "daily") setRows(dailyRows(start, end, rows));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    const result = await createPromotionAction({
      name,
      kind,
      startsOn,
      endsOn,
      climbMode: kind === "cumulative" ? climbMode : "",
      startAmount: kind === "cumulative" ? startAmount : "",
      climbAmount: kind === "cumulative" ? climbAmount : "",
      carryOver: kind === "besthand" && carryOver,
      requirements: rows.map((row) => ({ label: row.label, payout: row.payout, appliesOn: row.appliesOn })),
    });
    setPending(false);
    if (!result.ok) {
      setError(copy.errors[result.error]);
      return;
    }
    onCreated(result.promotion);
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onMouseDown={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="promotion-create-title"
        className="max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/10 bg-[#141226] p-5 shadow-lg shadow-black/40"
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={(event) => void submit(event)}
      >
        <h2 id="promotion-create-title" className="font-display text-lg font-semibold text-white">
          {copy.createTitle}
        </h2>
        <p className="mt-2 text-sm text-violet-100/70">{copy.createHint}</p>
        <div className="mt-4 grid gap-3">
          <Field label={copy.name}>
            <Input required value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={copy.from}>
              <Input type="date" required value={startsOn} onChange={(event) => changeDates(event.target.value, endsOn)} className="[color-scheme:dark]" />
            </Field>
            <Field label={copy.to}>
              <Input type="date" required value={endsOn} onChange={(event) => changeDates(startsOn, event.target.value)} className="[color-scheme:dark]" />
            </Field>
          </div>
          <div className="grid gap-2">
            <SwitchButton pressed={kind === "instant"} onPressedChange={() => chooseKind("instant")} className="min-h-11">
              {copy.instant}
            </SwitchButton>
            <SwitchButton pressed={kind === "cumulative"} onPressedChange={() => chooseKind("cumulative")} className="min-h-11">
              {copy.cumulative}
            </SwitchButton>
            <SwitchButton pressed={kind === "besthand"} onPressedChange={() => chooseKind("besthand")} className="min-h-11">
              {copy.besthand}
            </SwitchButton>
          </div>
          <p className="text-sm text-violet-100/60">{kind === "instant" ? copy.instantHint : kind === "besthand" ? copy.besthandHint : copy.cumulativeHint}</p>
          {kind === "cumulative" ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label={copy.opening}>
                  <Input inputMode="decimal" required value={startAmount} onChange={(event) => setStartAmount(event.target.value)} />
                </Field>
                <Field label={copy.climbsBy}>
                  <Input inputMode="decimal" required value={climbAmount} onChange={(event) => setClimbAmount(event.target.value)} />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <SwitchButton pressed={climbMode === "steady"} onPressedChange={() => chooseMode("steady")}>
                  {copy.sameEveryDay}
                </SwitchButton>
                <SwitchButton pressed={climbMode === "daily"} onPressedChange={() => chooseMode("daily")}>
                  {copy.differentEachDay}
                </SwitchButton>
              </div>
            </>
          ) : null}
          {kind === "besthand" ? (
            <div className="grid gap-2">
              <SwitchButton pressed={carryOver} onPressedChange={setCarryOver} className="min-h-11">
                {copy.carriesOver}
              </SwitchButton>
              <p className="text-sm text-violet-100/60">{copy.carriesOverHint}</p>
            </div>
          ) : null}
          <div className="grid max-h-64 gap-2 overflow-y-auto pr-1">
            {rows.map((row, index) => (
              <div key={row.key} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_7rem_auto]">
                <Field label={row.appliesOn ? formatShort(row.appliesOn, locale) : copy.requirement}>
                  <Input
                    required
                    value={row.label}
                    placeholder={index === 0 ? (kind === "besthand" ? copy.besthand : "Straight flush") : ""}
                    onChange={(event) => setRows((current) => current.map((item) => (item.key === row.key ? { ...item, label: event.target.value } : item)))}
                  />
                </Field>
                {kind !== "cumulative" ? (
                  <Field label={copy.payout}>
                    <Input
                      inputMode="decimal"
                      required
                      value={row.payout}
                      placeholder={index === 0 ? "300" : ""}
                      onChange={(event) => setRows((current) => current.map((item) => (item.key === row.key ? { ...item, payout: event.target.value } : item)))}
                    />
                  </Field>
                ) : (
                  <span />
                )}
                {kind === "instant" && rows.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="size-10 rounded-full px-0"
                    aria-label={copy.remove}
                    onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}
                  >
                    <X size={14} aria-hidden="true" />
                  </Button>
                ) : (
                  <span />
                )}
              </div>
            ))}
          </div>
          {kind === "instant" ? (
            <Button
              type="button"
              variant="ghost"
              className="justify-start rounded-full"
              onClick={() => setRows((current) => [...current, { key: `row-${current.length}-${Date.now()}`, label: "", payout: "", appliesOn: null }])}
            >
              <Plus size={14} aria-hidden="true" />
              {copy.addRequirement}
            </Button>
          ) : null}
          {error ? <p className="text-sm text-rose-200">{error}</p> : null}
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button type="button" variant="ghost" className="h-11 rounded-full" onClick={onClose}>
            {copy.cancel}
          </Button>
          <Button type="submit" disabled={pending} className="h-11 rounded-full">
            {copy.save}
          </Button>
        </div>
      </form>
    </div>
  );
}

function EntryDialog({
  promotion,
  entry,
  entries,
  earliest,
  copy,
  onClose,
  onSaved,
}: {
  promotion: PromotionRecord;
  entry: PromotionEntryInput;
  entries: PromotionEntryInput[];
  earliest: string;
  copy: PromotionCopy;
  onClose: () => void;
  onSaved: (entry: PromotionEntryInput) => void;
}) {
  const [date, setDate] = useState(entry.date);
  const [time, setTime] = useState(entry.time);
  const [requirementId, setRequirementId] = useState(entry.requirementId ?? promotion.requirements[0]?.id ?? "");
  const [won, setWon] = useState(entry.won);
  const [playerName, setPlayerName] = useState(entry.playerName);
  const [playerPhone, setPlayerPhone] = useState(entry.playerPhone);
  const [tableLabel, setTableLabel] = useState(entry.tableLabel);
  const [seat, setSeat] = useState(entry.seat);
  const [hand, setHand] = useState(entry.hand);
  const [handRank, setHandRank] = useState<number | null>(entry.handRank);
  const [handHigh, setHandHigh] = useState<number | null>(entry.handHigh);
  const [handLow, setHandLow] = useState<number | null>(entry.handLow);
  const [comment, setComment] = useState(entry.comment);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const standing = promotion.kind === "cumulative" ? requirementFor(promotion, date) : null;

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const nextRequirement = promotion.kind === "cumulative" ? (standing?.id ?? "") : requirementId;
    setPending(true);
    const result = await savePromotionEntryAction({
      id: entry.id,
      promotionId: promotion.id,
      date,
      time,
      requirementId: nextRequirement,
      won: promotion.kind === "instant" ? true : won,
      comment,
      kind: promotion.kind,
      playerName,
      playerPhone,
      tableLabel,
      seat,
      hand: promotion.kind === "besthand" && handRank !== null ? handText(handRank, handHigh, handLow, copy) : hand,
      handRank,
      handHigh,
      handLow,
      settle: entry.settle ?? "",
      paidOn: entry.paidOn ?? "",
    });
    setPending(false);
    if (!result.ok) {
      setError(copy.errors[result.error]);
      return;
    }
    onSaved(result.entry);
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onMouseDown={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="promotion-edit-title"
        className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-white/10 bg-[#141226] p-5"
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={(event) => void submit(event)}
      >
        <h2 id="promotion-edit-title" className="font-display text-lg font-semibold text-white">
          {copy.edit}
        </h2>
        <div className="mt-4 grid gap-3">
          <Field label={copy.date}>
            <Input type="date" required min={earliest > promotion.startsOn ? earliest : promotion.startsOn} max={promotion.endsOn} value={date} onChange={(event) => setDate(event.target.value)} className="[color-scheme:dark]" />
          </Field>
          <Field label={copy.time}>
            <TimeField label={copy.time} value={time} onChange={setTime} hourLabel={copy.hour} minuteLabel={copy.minute} />
          </Field>
          {promotion.kind === "besthand" ? (
            <>
              <Field label={copy.player}>
                <Input required value={playerName} onChange={(event) => setPlayerName(event.target.value)} />
              </Field>
              <Field label={copy.phone}>
                <Input type="tel" value={playerPhone} onChange={(event) => setPlayerPhone(event.target.value)} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={copy.table}>
                  <Input value={tableLabel} onChange={(event) => setTableLabel(event.target.value)} />
                </Field>
                <Field label={copy.seat}>
                  <Input value={seat} onChange={(event) => setSeat(event.target.value)} />
                </Field>
              </div>
              {handRank === null ? (
                <Field label={copy.hand}>
                  <Input required value={hand} onChange={(event) => setHand(event.target.value)} />
                </Field>
              ) : null}
              <HandPicker rank={handRank} high={handHigh} low={handLow} copy={copy} onRank={setHandRank} onHigh={setHandHigh} onLow={setHandLow} />
            </>
          ) : promotion.kind === "instant" ? (
            <Field label={copy.requirement}>
              <select
                required
                value={requirementId}
                onChange={(event) => setRequirementId(event.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0c0a16] px-3 py-2 text-sm text-white outline-none [color-scheme:dark]"
              >
                {promotion.requirements.map((requirement) => (
                  <option key={requirement.id} value={requirement.id}>
                    {requirement.label}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <Field label={copy.requirement}>
              <p className="rounded-xl border border-white/10 px-3 py-2 text-sm text-white">{standing?.label || copy.none}</p>
            </Field>
          )}
          <Field label={copy.comment}>
            <Input value={comment} onChange={(event) => setComment(event.target.value)} />
          </Field>
          {promotion.kind === "cumulative" ? (
            <SwitchButton pressed={won} onPressedChange={setWon}>
              {copy.won}
            </SwitchButton>
          ) : null}
          {error ? <p className="text-sm text-rose-200">{error}</p> : null}
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button type="button" variant="ghost" className="h-11 rounded-full" onClick={onClose}>
            {copy.cancel}
          </Button>
          <Button type="submit" disabled={pending || (promotion.kind === "besthand" && handRank !== null && !validHand(handRank, handHigh, handLow))} className="h-11 rounded-full">
            {copy.save}
          </Button>
        </div>
      </form>
    </div>
  );
}

function ConfirmDialog({
  title,
  body,
  confirmLabel,
  cancelLabel,
  onClose,
  onConfirm,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onMouseDown={onClose}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="promotion-confirm-title"
        aria-describedby="promotion-confirm-body"
        className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-white/10 bg-[#141226] p-5"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="promotion-confirm-title" className="font-display text-lg font-semibold text-white">
          {title}
        </h2>
        <p id="promotion-confirm-body" className="mt-2 text-sm text-violet-100/70">
          {body}
        </p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button type="button" variant="ghost" className="h-11 rounded-full" onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button type="button" variant="danger" className="h-11 rounded-full" onClick={onConfirm}>
            <Trash2 size={14} aria-hidden="true" />
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={cn("grid gap-1.5 text-xs text-violet-100/55", className)}>
      {label}
      {children}
    </label>
  );
}

function Metric({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={cn("rounded-2xl border px-3 py-3", highlight ? "border-violet-400/80 bg-violet-600/15" : "border-white/10 bg-[#141226]")}>
      <span className="block truncate text-xs text-violet-100/60">{label}</span>
      <span className="mt-1 block font-display text-base font-semibold leading-tight tabular-nums text-white">{value}</span>
    </div>
  );
}

function KeyStat({ icon: Icon, label, value }: { icon: typeof Trophy; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-white/5 py-2.5 text-sm last:border-b-0">
      <dt className="flex min-w-0 items-center gap-2 text-violet-100/70">
        <Icon size={15} className="shrink-0 text-violet-300" aria-hidden="true" />
        <span className="truncate">{label}</span>
      </dt>
      <dd className="max-w-[12rem] truncate text-right font-semibold text-white">{value}</dd>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#141226] px-3 py-3">
      <p className="truncate text-[11px] text-violet-100/55">{label}</p>
      <p className="truncate font-display text-lg font-semibold tabular-nums text-white">{value}</p>
    </div>
  );
}

function TrendChart({ points, locale }: { points: { date: string; amount: number }[]; locale: string }) {
  const [active, setActive] = useState<number | null>(null);
  const peak = Math.max(1, ...points.map((point) => point.amount));
  const step = Math.pow(10, Math.floor(Math.log10(peak))) / 2 || 1;
  const max = Math.ceil(peak / step) * step;
  const width = 120;
  const height = 52;
  const left = 22;
  const coords = points.map((point, index) => {
    const x = points.length <= 1 ? left + (width - left) / 2 : left + (index / (points.length - 1)) * (width - left);
    const y = height - 4 - (point.amount / max) * (height - 8);
    return { x, y };
  });
  const line = coords.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(" ");
  const area = coords.length
    ? `${line} L ${coords[coords.length - 1]?.x.toFixed(2) ?? left} ${height} L ${coords[0]?.x.toFixed(2) ?? left} ${height} Z`
    : "";
  const ticks = [0, 1, 2, 3, 4].map((index) => Math.round((max / 4) * index));
  const labels = [0, Math.floor((points.length - 1) / 2), points.length - 1].filter((index, position, all) => index >= 0 && all.indexOf(index) === position);
  const hovered = active !== null ? points[active] : null;

  return (
    <figure className="mt-3">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-40 w-full"
        role="img"
        onPointerMove={(event) => {
          if (points.length === 0) return;
          const rect = event.currentTarget.getBoundingClientRect();
          const x = rect.width === 0 ? left : ((event.clientX - rect.left) / rect.width) * width;
          const index = points.length <= 1 ? 0 : Math.round(((x - left) / (width - left)) * (points.length - 1));
          setActive(Math.max(0, Math.min(points.length - 1, index)));
        }}
        onPointerLeave={() => setActive(null)}
      >
        <defs>
          <linearGradient id="promotion-trend-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((tick) => {
          const y = height - 4 - (tick / max) * (height - 8);
          return (
            <g key={tick}>
              <line x1={left} x2={width} y1={y} y2={y} stroke="rgba(255,255,255,0.06)" strokeWidth="0.3" />
              <text x="0" y={y + 1} fill="rgba(221,214,254,0.45)" fontSize="3.2">
                {tick}
              </text>
            </g>
          );
        })}
        {area ? <path d={area} fill="url(#promotion-trend-fill)" /> : null}
        {line ? <path d={line} fill="none" stroke="#c4b5fd" strokeWidth="0.8" strokeLinejoin="round" strokeLinecap="round" /> : null}
        {points.length <= 40
          ? coords.map((point, index) => <circle key={points[index]?.date ?? index} cx={point.x} cy={point.y} r="1.1" fill="#ddd6fe" />)
          : null}
        {active !== null && coords[active] ? <circle cx={coords[active].x} cy={coords[active].y} r="1.8" fill="#ffffff" stroke="#c4b5fd" strokeWidth="0.6" /> : null}
      </svg>
      <div className="flex justify-between pl-8 text-[11px] text-violet-100/45">
        {labels.map((index) => (
          <span key={points[index]?.date ?? index}>{points[index] ? formatShort(points[index].date, locale) : ""}</span>
        ))}
      </div>
      <p className="mt-1 text-right text-xs tabular-nums text-violet-100/70">
        {hovered ? `${formatShort(hovered.date, locale)} · ${money(hovered.amount, locale)}` : ""}
      </p>
    </figure>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-white/5 py-2 text-sm last:border-b-0">
      <dt className="text-violet-100/70">{label}</dt>
      <dd className="text-right font-semibold text-white">{value}</dd>
    </div>
  );
}

function dailyRows(start: string, end: string, current: DraftRow[]) {
  return eachDay(start, end).map((date) => {
    const existing = current.find((row) => row.appliesOn === date);
    return existing ?? { key: date, label: "", payout: "", appliesOn: date };
  });
}

function requirementIdFor(promotion: PromotionRecord, date: string, selected: string) {
  if (promotion.kind === "instant") {
    return promotion.requirements.some((requirement) => requirement.id === selected) ? selected : (promotion.requirements[0]?.id ?? "");
  }
  return requirementFor(promotion, date)?.id ?? promotion.requirements[0]?.id ?? "";
}

function inside(promotion: PromotionRecord, date: string) {
  return date >= promotion.startsOn && date <= promotion.endsOn;
}

function initialId(promotions: PromotionRecord[], today: string) {
  return promotions.find((promotion) => promotion.startsOn <= today && today <= promotion.endsOn)?.id ?? promotions[0]?.id ?? null;
}

function place(entries: PromotionEntryInput[], entry: PromotionEntryInput) {
  const previous = entries.find((item) => item.id === entry.id);
  return [...entries.filter((item) => item.id !== entry.id), { ...entry, createdAt: entry.createdAt || previous?.createdAt || new Date().toISOString() }];
}

function localToday() {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function nowDraft() {
  const now = new Date();
  const minute = Math.floor(now.getMinutes() / 5) * 5;
  return { date: localToday(), time: `${pad(now.getHours())}:${pad(minute)}` };
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function phoneHref(phone: string) {
  const digits = phone.replace(/[^\d+]/g, "");
  return `tel:${digits}`;
}

const HAND_KEYS = {
  10: "royal",
  9: "straightFlush",
  8: "quads",
  7: "fullHouse",
  6: "flush",
  5: "straight",
  4: "trips",
  3: "twoPair",
  2: "pair",
  1: "highCard",
} as const;

function HandPicker({
  rank,
  high,
  low,
  copy,
  onRank,
  onHigh,
  onLow,
}: {
  rank: number | null;
  high: number | null;
  low: number | null;
  copy: PromotionCopy;
  onRank: (rank: number | null) => void;
  onHigh: (rank: number | null) => void;
  onLow: (rank: number | null) => void;
}) {
  const cards = handCards(rank);
  return (
    <>
      <Field label={copy.hand} className="col-span-2 min-w-0 lg:min-w-40 lg:w-auto">
        <select
          required={rank !== null}
          value={rank ?? ""}
          onChange={(event) => {
            const next = event.target.value ? Number(event.target.value) : null;
            onRank(next);
            if (handCards(next) < 1) onHigh(null);
            if (handCards(next) < 2) onLow(null);
          }}
          className="h-11 w-full rounded-full border border-white/10 bg-[#0c0a16] px-3 text-sm text-white outline-none [color-scheme:dark] lg:h-10"
        >
          <option value="">{copy.none}</option>
          {HAND_RANKS.filter((value) => value >= QUALIFYING_RANK || value === rank).map((value) => (
            <option key={value} value={value}>
              {copy.hands[HAND_KEYS[value]]}
            </option>
          ))}
        </select>
      </Field>
      {cards >= 1 ? (
        <Field label={rank === 8 ? copy.principalCard : copy.mainCard} className="min-w-0 lg:w-28">
          <select
            required
            value={high ?? ""}
            onChange={(event) => {
              const next = event.target.value ? Number(event.target.value) : null;
              onHigh(next);
              if (rank === 8 && next !== null && next === low) onLow(null);
            }}
            className="h-11 w-full rounded-full border border-white/10 bg-[#0c0a16] px-3 text-sm text-white outline-none [color-scheme:dark] lg:h-10"
          >
            <option value="">{copy.none}</option>
            {CARD_RANKS.map((value) => (
              <option key={value} value={value}>
                {cardLabel(value)}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      {cards >= 2 ? (
        <Field label={rank === 8 ? copy.kicker : copy.secondCard} className="min-w-0 lg:w-28">
          <select required value={low ?? ""} onChange={(event) => onLow(event.target.value ? Number(event.target.value) : null)} className="h-11 w-full rounded-full border border-white/10 bg-[#0c0a16] px-3 text-sm text-white outline-none [color-scheme:dark] lg:h-10">
            <option value="">{copy.none}</option>
            {CARD_RANKS.filter((value) => rank !== 8 || value !== high).map((value) => (
              <option key={value} value={value}>
                {cardLabel(value)}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
    </>
  );
}

function handText(rank: number | null, high: number | null, low: number | null, copy: PromotionCopy) {
  if (!rank) return "";
  const name = copy.hands[HAND_KEYS[rank as keyof typeof HAND_KEYS]];
  if (high !== null && low !== null) return `${name}, ${cardLabel(high)} · ${cardLabel(low)}`;
  if (high !== null) return `${name}, ${cardLabel(high)}`;
  return name;
}

function clampDate(date: string, start: string, end: string) {
  if (date < start) return start;
  if (date > end) return end;
  return date;
}

function HighHandStep({
  closed,
  rows,
  leaders,
  standing,
  tomorrow,
  carries,
  copy,
  locale,
  payingId,
  error,
  today,
  canBackEdit,
  onSave,
}: {
  closed: boolean;
  rows: PricedPromotionEntry[];
  leaders: Set<string>;
  standing: number;
  tomorrow: number | null;
  carries: boolean;
  copy: PromotionCopy;
  locale: string;
  payingId: string | null;
  error: string;
  today: string;
  canBackEdit: boolean;
  onSave: (entry: PricedPromotionEntry, patch: { comment?: string; settle?: Settle | null; paidOn?: string | null }) => void;
}) {
  const qualifiers = rows.filter((entry) => leaders.has(entry.id) && (entry.handRank ?? 0) >= QUALIFYING_RANK);
  const current = !closed
    ? 1
    : qualifiers.length === 0
      ? 2
      : qualifiers.some((entry) => entry.settle === "call" || entry.settle === "called" || entry.settle === "settled")
        ? 4
        : 3;
  const steps = [copy.stepLog, copy.stepClose, copy.stepChoose, copy.stepPickup];
  return (
    <section className="shrink-0 rounded-2xl border border-white/10 bg-[#141226] p-3 lg:p-4">
      <div className="lg:hidden">
        <div className="flex gap-1" aria-hidden="true">
          {steps.map((label, index) => (
            <span key={label} className={cn("h-1.5 flex-1 rounded-full", index + 1 === current ? "bg-violet-500" : index + 1 < current ? "bg-violet-500/40" : "bg-white/10")} />
          ))}
        </div>
        <p className="mt-2 text-sm font-semibold text-white">{steps[current - 1]}</p>
      </div>
      <ol className="hidden flex-wrap gap-2 text-sm lg:flex">
        {steps.map((label, index) => (
          <li key={label} className={cn("whitespace-nowrap rounded-full px-3 py-1.5", index + 1 === current ? "bg-violet-600 font-semibold text-white" : "text-violet-100/45")}>
            {label}
          </li>
        ))}
      </ol>
      <div className="mt-4 grid gap-3">
        {qualifiers.length === 0 ? (
          <p className="text-sm text-violet-100/75">
            {closed
              ? `${carries ? copy.noQuads : copy.stays} ${money(standing, locale)}${tomorrow === null ? "" : ` → ${money(tomorrow, locale)}`}`
              : rows.length === 0
                ? copy.noHands
                : carries
                  ? copy.noQuads
                  : copy.stays}
          </p>
        ) : (
          qualifiers.map((entry) => (
            <div key={entry.id} className="rounded-xl border border-violet-300/20 bg-violet-400/10 p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold text-white">
                  {entry.playerName}
                  <span className="ml-2 text-sm font-normal text-violet-100/70">
                    {entry.hand}
                    {spot(entry) ? ` · ${spot(entry)}` : ""}
                  </span>
                </p>
                <p className="font-display text-lg font-semibold tabular-nums text-white">{money(closed ? entry.amount : standing, locale)}</p>
              </div>
              {entry.playerPhone ? (
                <a href={phoneHref(entry.playerPhone)} className="mt-1 inline-flex min-h-11 items-center text-sm text-violet-100 underline underline-offset-2">
                  {entry.playerPhone}
                </a>
              ) : (
                <p className="mt-1 text-sm text-amber-100">{copy.phoneNeeded}</p>
              )}
              <p className="mt-1 text-sm text-violet-100/70">
                {copy.wonOn} {formatShort(entry.date, locale)}
                {entry.paidOn ? ` · ${copy.paidOn} ${formatShort(entry.paidOn, locale)}` : ""}
              </p>
              {closed ? null : <p className="mt-2 text-sm text-violet-100/70">{copy.closeFirst}</p>}
              <div className="mt-3">
                <NightSwitches entry={entry} disabled={!closed || payingId === entry.id || (entry.date < today && !canBackEdit)} copy={copy} today={today} onSave={onSave} />
              </div>
              {closed && (canBackEdit || entry.date >= today) ? <NoteField comment={entry.comment} placeholder={copy.note} onSave={(comment) => onSave(entry, { comment })} /> : null}
            </div>
          ))
        )}
        {error ? <p className="text-sm text-rose-200">{error}</p> : null}
      </div>
    </section>
  );
}

function NightSwitches({
  entry,
  disabled,
  copy,
  today,
  onSave,
}: {
  entry: PricedPromotionEntry;
  disabled: boolean;
  copy: PromotionCopy;
  today: string;
  onSave: (entry: PricedPromotionEntry, patch: { settle?: Settle | null; paidOn?: string | null }) => void;
}) {
  const paidTonight = entry.settle === "tonight";
  const callPath = entry.settle === "call" || entry.settle === "called" || entry.settle === "settled";
  return (
    <div className="grid gap-2">
      <div className="flex gap-2">
        <Choice pressed={paidTonight} disabled={disabled} tone="green" on={(next) => onSave(entry, next ? { settle: "tonight", paidOn: entry.date } : { settle: null, paidOn: null })}>
          {copy.paidTonight}
        </Choice>
        <Choice pressed={callPath} disabled={disabled} tone="amber" on={(next) => onSave(entry, next ? { settle: "call", paidOn: null } : { settle: null, paidOn: null })}>
          {copy.callTomorrow}
        </Choice>
      </div>
      {callPath ? <FollowUpSwitches entry={entry} disabled={disabled} copy={copy} today={today} onSave={onSave} /> : null}
    </div>
  );
}

function FollowUpSwitches({
  entry,
  disabled,
  copy,
  today,
  onSave,
}: {
  entry: PricedPromotionEntry;
  disabled: boolean;
  copy: PromotionCopy;
  today: string;
  onSave: (entry: PricedPromotionEntry, patch: { settle?: Settle | null; paidOn?: string | null }) => void;
}) {
  const called = entry.settle === "called" || entry.settle === "settled";
  const picked = entry.settle === "settled";
  const paid = today < entry.date ? entry.date : today;
  return (
    <div className="flex w-full gap-2 lg:w-auto">
      <Choice pressed={called} disabled={disabled} tone="sky" on={(next) => onSave(entry, { settle: next ? "called" : "call", paidOn: null })}>
        {copy.called}
      </Choice>
      <Choice pressed={picked} disabled={disabled} tone="green" on={(next) => onSave(entry, next ? { settle: "settled", paidOn: paid } : { settle: "called", paidOn: null })}>
        {copy.pickedUp}
      </Choice>
    </div>
  );
}

function Choice({
  pressed,
  disabled,
  tone,
  on,
  children,
}: {
  pressed: boolean;
  disabled?: boolean;
  tone: "green" | "amber" | "sky";
  on: (pressed: boolean) => void;
  children: ReactNode;
}) {
  const onClass = tone === "green" ? "bg-emerald-600 text-white" : tone === "amber" ? "bg-amber-500 text-black" : "bg-sky-500 text-white";
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={() => on(!pressed)}
      className={cn("min-h-11 flex-1 rounded-full px-3 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 lg:h-10 lg:flex-none lg:px-4", pressed ? onClass : "bg-black text-white/80 ring-1 ring-inset ring-white/15")}
    >
      {children}
    </button>
  );
}

function NoteField({ comment, placeholder, onSave }: { comment: string; placeholder: string; onSave: (comment: string) => void }) {
  const [value, setValue] = useState(comment);
  useEffect(() => setValue(comment), [comment]);
  return (
    <Input
      value={value}
      placeholder={placeholder}
      aria-label={placeholder}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => {
        if (value.trim() !== comment) onSave(value.trim());
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
      className="mt-3 h-11 w-full rounded-full text-sm lg:h-9 lg:max-w-sm"
    />
  );
}

function handStatus(entry: PricedPromotionEntry, leader: boolean, closed: boolean, copy: PromotionCopy, locale: string) {
  if (entry.settle === "tonight") return withPaidDate(copy.paidTonight, entry.paidOn, locale);
  if (entry.settle === "call") return copy.toCall;
  if (entry.settle === "called") return copy.called;
  if (entry.settle === "settled") return withPaidDate(copy.pickedUp, entry.paidOn, locale);
  if (leader && !closed) return copy.leading;
  if (leader && closed) return copy.winner;
  return copy.none;
}

function withPaidDate(label: string, paidOn: string | null, locale: string) {
  return paidOn ? `${label} · ${formatShort(paidOn, locale)}` : label;
}

function spot(entry: { tableLabel: string; seat: string }) {
  return [entry.tableLabel, entry.seat].filter(Boolean).join(" · ");
}

function formatDate(date: string, locale: string) {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return date;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, day)));
}

function formatShort(date: string, locale: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1)));
}

function formatRange(start: string, end: string, locale: string) {
  return `${formatShort(start, locale)} – ${formatDate(end, locale)}`;
}

function money(amount: number, locale: string) {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
}
