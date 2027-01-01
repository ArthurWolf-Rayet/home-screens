'use client';

import { useMemo, useState } from 'react';
import { Check, Snowflake } from 'lucide-react';
import type {
  MealBoardEffort, MealBoardState, MealSettings, MealSlotType, PlannedMeal, SavedMeal, TimeFormat,
} from '@/types/config';
import type { MealBoardChange } from '@/lib/meal-client';
import {
  SLOT_META, SLOT_ORDER, SLOT_TIME_PRESETS, formatMealTime, formatShortDayMonth, getLocalizedDayNames,
  getWeekDatesForRange, mealSlotLabel, resolveMealTimeFormat, resolvePlannedMealTime,
} from '@/lib/meal-constants';
import {
  boardMarkFor, boardSlotAt, boardThanksAt, boardThawItems, mealBoardEffort, mealBoardPlanLists, whatsInIt, type BoardThawItem,
} from '@/lib/meal-board';
import { isoWeekday } from '@/lib/iso-date';
import { withAlpha } from '@/lib/hex-color';
import { useCameHomeFacts } from '@/hooks/useCameHomeFacts';
import { useFamilyData } from '@/hooks/useFamilyData';
import { useFormattingLocale, useTranslate } from '@/i18n';
import MealsThanksSheet from './MealsThanksSheet';
import PrimaryButton from './PrimaryButton';
import { REMOTE_ACCENT, REMOTE_ACCENT_INK, REMOTE_ON_ACCENT, SECTION_HEADING } from './remote-styles';

interface MealsBoardViewProps {
  savedMeals: SavedMeal[];
  plan: PlannedMeal[];
  board: MealBoardState;
  settings: MealSettings;
  globalTimeFormat: TimeFormat;
  todayISO: string;
  nowMinutes: number;
  /** The plan lives in Mealie: the board works with the Home Screens plan. */
  fromMealie: boolean;
  onChange: (body: MealBoardChange) => Promise<boolean>;
}

type ThankMeal = { slot: MealSlotType; name: string; mealId?: string };

const EFFORT_COLOR: Record<MealBoardEffort, string> = {
  easy: 'var(--hs-success)',
  effort: 'var(--hs-accent)',
};

const QUIET_BUTTON = {
  minHeight: 36,
  padding: '4px 12px',
  fontSize: 12,
  fontWeight: 600,
  borderRadius: 8,
  border: '1px solid var(--hs-border)',
  background: 'transparent',
  color: 'var(--hs-text-muted)',
  fontFamily: 'inherit',
  cursor: 'pointer',
} as const;

const SMALL_FIELD = {
  minHeight: 40,
  padding: '4px 10px',
  fontSize: 14,
  borderRadius: 8,
  border: '1px solid var(--hs-border)',
  background: 'var(--hs-bg-panel)',
  color: 'var(--hs-text-primary)',
  fontFamily: 'inherit',
} as const;

/**
 * The meal board on the phone: today's meals (from today's plan by default,
 * with Change, Confirm and Send thanks to chef), then this week's planned
 * meals in two lists, Easy and Effort. Rules live in `meal-board.ts`.
 */
export default function MealsBoardView({
  savedMeals, plan, board, settings, globalTimeFormat, todayISO, nowMinutes, fromMealie, onChange,
}: MealsBoardViewProps) {
  const t = useTranslate('remote');
  const tModules = useTranslate('modules');
  const tModulesRaw = tModules as unknown as (key: string, vars?: Record<string, string | number>) => string;
  const tBoard = (key: string, vars?: Record<string, string | number>) => tModulesRaw(`meal-planner.board.${key}`, vars);
  const locale = useFormattingLocale();
  const facts = useCameHomeFacts();
  const { members, loaded: rosterLoaded, error: rosterError } = useFamilyData();
  const roster: 'loading' | 'ready' | 'failed' = rosterLoaded ? 'ready' : rosterError ? 'failed' : 'loading';
  const timeFormat = resolveMealTimeFormat(settings, globalTimeFormat);
  const slots = useMemo(() => SLOT_ORDER.filter((s) => settings.enabledSlots.includes(s)), [settings.enabledSlots]);
  const weekDates = useMemo(() => getWeekDatesForRange(todayISO, settings.weekStartDay), [todayISO, settings.weekStartDay]);
  const lists = useMemo(
    () => mealBoardPlanLists(board, plan, savedMeals, slots, todayISO, settings.weekStartDay, facts),
    [board, plan, savedMeals, slots, todayISO, settings.weekStartDay, facts],
  );
  const dayNames = useMemo(() => getLocalizedDayNames(locale, 'short'), [locale]);
  const [slot, setSlot] = useState<MealSlotType>(() => {
    const free = slots.find((s) => !board.chosen.some((c) => c.date === todayISO && c.slot === s));
    return free ?? slots[0] ?? 'dinner';
  });
  const [busy, setBusy] = useState(false);
  const [thankMeal, setThankMeal] = useState<ThankMeal | null>(null);
  const [thankMemberId, setThankMemberId] = useState<string | null>(null);
  const [pendingTime, setPendingTime] = useState<{ kind: 'choose' | 'setTime'; mealId?: string; effort?: MealBoardEffort; mealName: string } | null>(null);
  const [timeValue, setTimeValue] = useState<string>(() => SLOT_TIME_PRESETS[slot]?.[0] ?? '18:00');

  const run = async (body: MealBoardChange): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    const ok = await onChange(body);
    setBusy(false);
    return ok;
  };

  const thawFor = (meal: SavedMeal, targetSlot: MealSlotType, time?: string): BoardThawItem[] => boardThawItems({
    meal,
    choice: { date: todayISO, slot: targetSlot, mealId: meal.id, ...(time ? { time } : {}) },
    slot: targetSlot, settings, facts, todayISO, nowMinutes,
  });

  const pick = (meal: SavedMeal, effort: MealBoardEffort) => {
    const hasFrozen = thawFor(meal, slot).length > 0;
    if (hasFrozen && !settings.defaultSlotTimes[slot]) {
      setTimeValue(SLOT_TIME_PRESETS[slot]?.[0] ?? '18:00');
      setPendingTime({ kind: 'choose', mealId: meal.id, effort, mealName: meal.name });
      return;
    }
    void run({ action: 'choose', date: todayISO, slot, mealId: meal.id, effort });
  };

  const confirmPendingTime = async () => {
    if (!pendingTime) return;
    const ok = pendingTime.kind === 'setTime' || !pendingTime.mealId || !pendingTime.effort
      ? await run({ action: 'setTime', date: todayISO, slot, time: timeValue })
      : await run({ action: 'choose', date: todayISO, slot, mealId: pendingTime.mealId, effort: pendingTime.effort, time: timeValue });
    if (ok) setPendingTime(null);
  };

  const sendThanks = async (meal: ThankMeal, memberId: string) => {
    if (busy) return;
    setThankMemberId(memberId);
    const ok = await run({
      action: 'cook',
      date: todayISO,
      slot: meal.slot,
      memberId,
      mealName: meal.name,
      ...(meal.mealId ? { mealId: meal.mealId } : {}),
    });
    setThankMemberId(null);
    if (ok) setThankMeal(null);
  };

  const slotLabel = (s: MealSlotType) => mealSlotLabel(settings, s, tModules);
  const timeLabel = (time: string) => formatMealTime(time, timeFormat, locale);

  const renderThaw = (items: BoardThawItem[], s: MealSlotType) => {
    if (items.length === 0) return null;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
        {items.map((item) => {
          const out = item.outAt ? timeLabel(item.outAt) : '';
          const text = item.takenOut
            ? tBoard('thaw.done', { name: item.name })
            : !item.servingTime
              ? tBoard('thaw.noTime', { name: item.name })
              : item.late
                ? tBoard('thaw.late', { name: item.name, time: out })
                : item.dayBefore
                  ? tBoard('thaw.dayBefore', { name: item.name, time: out })
                  : tBoard('thaw.takeOut', { name: item.name, time: out });
          return (
            <div key={item.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: item.late && !item.takenOut ? 'var(--hs-warning-ink)' : 'var(--hs-text-muted)', opacity: item.takenOut ? 0.6 : 1 }}>
              <button
                type="button"
                className="press-scale-xs"
                aria-pressed={item.takenOut}
                aria-label={tBoard('thaw.tick', { name: item.name })}
                disabled={busy}
                onClick={() => void run({ action: 'takenOut', date: todayISO, slot: s, item: item.key })}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 4, minHeight: 32, padding: '2px 10px',
                  borderRadius: 999, border: '1px solid var(--hs-border)',
                  background: item.takenOut ? 'var(--hs-bg-hover)' : 'transparent',
                  color: 'inherit', fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer', flexShrink: 0,
                }}
              >
                {item.takenOut ? <Check size={13} aria-hidden /> : <Snowflake size={13} aria-hidden />}
                {t('mealsBoard.takenOut')}
              </button>
              <span>{text}</span>
            </div>
          );
        })}
      </div>
    );
  };

  const renderChosen = (s: MealSlotType) => {
    const meta = SLOT_META[s];
    const slotMeal = boardSlotAt(board, todayISO, s, plan, savedMeals, settings.weekStartDay);
    const thank = boardThanksAt(board, todayISO, s);
    const isPicked = s === slot;
    const time = slotMeal
      ? slotMeal.choice?.time ?? resolvePlannedMealTime(slotMeal.planned, s, settings.defaultSlotTimes)
      : undefined;
    const thaw = slotMeal?.meal
      ? boardThawItems({
          meal: slotMeal.meal,
          choice: slotMeal.choice ?? {
            date: todayISO, slot: s, mealId: slotMeal.meal.id,
            ...(slotMeal.planned?.time ? { time: slotMeal.planned.time } : {}),
          },
          slot: s, settings, facts, todayISO, nowMinutes,
        })
      : [];
    const mark = slotMeal?.meal ? boardMarkFor(slotMeal.meal, board, facts) : null;
    return (
      <div
        key={s}
        data-testid="meals-board-slot"
        data-slot={s}
        onClick={() => { setSlot(s); setPendingTime(null); }}
        style={{
          padding: '10px 12px', borderRadius: 10, cursor: 'pointer',
          border: isPicked ? `1px solid ${meta.color}` : '1px solid var(--hs-border)',
          background: slotMeal ? withAlpha(meta.color, 0.07) : 'var(--hs-bg-panel)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: meta.color }}>
            {slotLabel(s)}
          </span>
          {time && <span style={{ fontSize: 11, color: 'var(--hs-text-faint)' }}>{timeLabel(time)}</span>}
          {slotMeal?.fromPlan && (
            <span style={{ fontSize: 11, color: 'var(--hs-text-faint)' }}>{tBoard('fixed')}</span>
          )}
          {isPicked && (
            <span style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 600, color: 'var(--hs-text-muted)' }}>
              {t('mealsBoard.choosingFor', { slot: slotLabel(s) })}
            </span>
          )}
        </div>
        {slotMeal ? (
          <div style={{ marginTop: 4 }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--hs-text-primary)' }}>{slotMeal.name}</div>
            {slotMeal.meal && whatsInIt(slotMeal.meal) && (
              <div style={{ fontSize: 12, color: 'var(--hs-text-muted)', marginTop: 2 }}>{whatsInIt(slotMeal.meal)}</div>
            )}
            {mark && (mark.useFirst || mark.useBy) && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                {mark.useFirst && (
                  <span style={{ fontSize: 11, fontWeight: 700, borderRadius: 999, padding: '1px 8px', background: withAlpha(REMOTE_ACCENT, 0.14), color: REMOTE_ACCENT_INK }}>
                    {tBoard('useFirst')}
                  </span>
                )}
                {mark.useBy && (
                  <span style={{ fontSize: 11, borderRadius: 999, padding: '1px 8px', background: 'var(--hs-bg-card)', color: 'var(--hs-text-muted)' }}>
                    {tBoard('useBy', { day: formatShortDayMonth(mark.useBy, locale) })}
                  </span>
                )}
              </div>
            )}
            {renderThaw(thaw, s)}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 8 }}>
              <button
                type="button"
                className="press-scale-sm"
                data-testid="meals-board-confirm"
                aria-pressed={slotMeal.confirmed}
                disabled={busy}
                onClick={(e) => {
                  e.stopPropagation();
                  void run({ action: 'confirm', date: todayISO, slot: s, mealId: slotMeal.key, confirmed: !slotMeal.confirmed });
                }}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 4, minHeight: 36, padding: '0 14px',
                  borderRadius: 8, border: 0, background: meta.color, color: REMOTE_ON_ACCENT,
                  fontFamily: 'inherit', fontSize: 12, fontWeight: 700, cursor: 'pointer',
                }}
              >
                <Check size={14} aria-hidden />
                {tBoard(slotMeal.confirmed ? 'confirmed' : 'confirm')}
              </button>
              <button
                type="button"
                className="press-scale-sm"
                data-testid="meals-board-cooked"
                disabled={busy}
                onClick={(e) => {
                  e.stopPropagation();
                  setThankMeal({ slot: s, name: slotMeal.name, ...(slotMeal.meal ? { mealId: slotMeal.meal.id } : {}) });
                }}
                style={QUIET_BUTTON}
              >
                {tBoard('cooked')}
              </button>
              <button
                type="button"
                className="press-scale-sm"
                data-testid="meals-board-change"
                onClick={(e) => { e.stopPropagation(); setSlot(s); }}
                style={QUIET_BUTTON}
              >
                {tBoard('change')}
              </button>
              {thaw.some((i) => !i.takenOut && !i.servingTime) && (
                <button
                  type="button"
                  className="press-scale-sm"
                  data-testid="meals-board-set-time"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSlot(s);
                    setTimeValue(SLOT_TIME_PRESETS[s]?.[0] ?? '18:00');
                    setPendingTime({ kind: 'setTime', mealId: slotMeal.meal?.id, effort: slotMeal.meal ? mealBoardEffort(slotMeal.meal) : undefined, mealName: slotMeal.name });
                  }}
                  style={QUIET_BUTTON}
                >
                  {tBoard('setTime')}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
            <span
              data-testid={thank ? 'meals-board-thanks' : undefined}
              style={{ fontSize: 12, color: thank ? 'var(--hs-text-muted)' : 'var(--hs-text-faint)' }}
            >
              {thank
                ? tBoard('thanked', { member: thank.memberName, meal: thank.mealName })
                : tBoard('nothingChosen')}
            </span>
            <PrimaryButton
              compact
              disabled={busy}
              onClick={(e) => { e.stopPropagation(); setSlot(s); setPendingTime(null); }}
              style={{ marginLeft: 'auto', marginTop: 0, fontSize: 12, padding: '0 14px', minHeight: 36 }}
            >
              {tBoard('choose')}
            </PrimaryButton>
          </div>
        )}
      </div>
    );
  };

  const renderList = (effort: MealBoardEffort) => {
    const rows = lists[effort];
    return (
      <section data-testid={`meals-board-list-${effort}`} style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 8 }}>
          <h4 style={{ ...SECTION_HEADING, margin: 0 }}>{tBoard(`effort.${effort}`)}</h4>
          <span style={{ fontSize: 12, color: 'var(--hs-text-faint)' }}>
            {tBoard('planned', { count: rows.length })}
          </span>
        </div>
        {rows.length === 0 ? (
          <p style={{ margin: 0, fontSize: 12, color: 'var(--hs-text-faint)' }}>{tBoard('listEmpty')}</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {rows.map((row) => {
              const what = row.meal ? whatsInIt(row.meal) : null;
              const mark = row.meal ? boardMarkFor(row.meal, board, facts) : null;
              const choosable = !!row.meal && !row.meal.id.startsWith('mealie:');
              return (
                <div
                  key={`${row.date}|${row.slot}`}
                  data-testid="meals-board-row"
                  style={{
                    padding: '10px 12px', borderRadius: 10, border: '1px solid var(--hs-border)', background: 'var(--hs-bg-panel)',
                    borderLeft: `3px solid ${row.useFirst ? REMOTE_ACCENT_INK : EFFORT_COLOR[effort]}`,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 11, color: 'var(--hs-text-faint)' }}>
                        {weekDates.includes(row.date) ? dayNames[isoWeekday(row.date)] : formatShortDayMonth(row.date, locale)} · {slotLabel(row.slot)}
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--hs-text-primary)' }}>{row.name}</div>
                      {what && <div style={{ fontSize: 12, color: 'var(--hs-text-muted)', marginTop: 2 }}>{what}</div>}
                      {mark?.useFirst && mark.useBy && (
                        <div style={{ fontSize: 11, color: 'var(--hs-text-faint)', marginTop: 2 }}>
                          {tBoard('useBy', { day: formatShortDayMonth(mark.useBy, locale) })}
                        </div>
                      )}
                    </div>
                    {choosable && row.meal && (
                      <PrimaryButton
                        compact
                        data-testid="meals-board-choose"
                        disabled={busy}
                        onClick={() => pick(row.meal!, row.effort)}
                        aria-label={tBoard('chooseMealAria', { meal: row.name, slot: slotLabel(slot) })}
                        style={{ marginTop: 0, minHeight: 44, padding: '0 14px', fontSize: 13, flexShrink: 0 }}
                      >
                        {tBoard('choose')}
                      </PrimaryButton>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  };

  if (fromMealie) {
    return (
      <div style={{ padding: '24px 8px 80px', textAlign: 'center' }}>
        <p style={{ fontSize: 14, color: 'var(--hs-text-muted)', lineHeight: 1.5 }}>{t('mealsBoard.mealieUnavailable')}</p>
      </div>
    );
  }

  return (
    <div style={{ paddingBottom: 80 }} data-testid="meals-board">
      {pendingTime && (
        <div style={{ marginBottom: 16, padding: '12px 14px', borderRadius: 12, border: '1px solid var(--hs-border)', background: 'var(--hs-bg-panel)' }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--hs-text-primary)', marginBottom: 8 }}>
            {t('mealsBoard.pickTimePrompt', { meal: pendingTime.mealName, slot: slotLabel(slot) })}
          </div>
          <input
            type="time"
            value={timeValue}
            onChange={(e) => setTimeValue(e.target.value)}
            aria-label={t('mealsBoard.pickTimeAria')}
            style={SMALL_FIELD}
          />
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <PrimaryButton
              compact
              disabled={busy}
              onClick={() => void confirmPendingTime()}
              style={{ marginTop: 0, minHeight: 40, fontSize: 13, padding: '0 14px' }}
            >
              {t('mealsBoard.pickTimeButton', { time: timeLabel(timeValue) })}
            </PrimaryButton>
            <button
              type="button"
              className="press-scale-sm"
              onClick={() => setPendingTime(null)}
              style={{ ...QUIET_BUTTON, minHeight: 40, padding: '0 14px', fontSize: 13 }}
            >
              {t('mealsBoard.cancel')}
            </button>
          </div>
        </div>
      )}

      <section style={{ marginBottom: 20 }}>
        <h4 style={{ ...SECTION_HEADING, marginBottom: 8 }}>{t('mealsBoard.chosenHeading')}</h4>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {slots.map(renderChosen)}
        </div>
      </section>

      {savedMeals.length === 0 && plan.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--hs-text-faint)', padding: '8px 0' }}>{tBoard('noMeals')}</p>
      ) : (
        <>
          <h4 style={{ ...SECTION_HEADING, marginBottom: 4 }}>{t('mealsBoard.listHeading')}</h4>
          {renderList('easy')}
          {renderList('effort')}
        </>
      )}

      <section>
        <h4 style={{ ...SECTION_HEADING, marginBottom: 8 }}>{t('mealsBoard.aimsHeading')}</h4>
        <div style={{ display: 'flex', gap: 12 }}>
          {(['easy', 'effort'] as const).map((effort) => (
            <label key={effort} style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--hs-text-muted)' }}>
              {tBoard(`effort.${effort}`)}
              <input
                key={`${effort}-${board.aims[effort]}`}
                type="number"
                min={0}
                max={28}
                defaultValue={board.aims[effort]}
                disabled={busy}
                aria-label={t('mealsBoard.aimAria', { list: tBoard(`effort.${effort}`) })}
                onBlur={(e) => {
                  const value = Number(e.target.value);
                  if (!Number.isFinite(value) || value === board.aims[effort]) return;
                  void run({ action: 'aims', [effort]: value });
                }}
                style={SMALL_FIELD}
              />
            </label>
          ))}
        </div>
      </section>

      {thankMeal && (
        <MealsThanksSheet
          mealName={thankMeal.name}
          members={members}
          roster={roster}
          busy={busy}
          busyMemberId={thankMemberId}
          onPick={(member) => void sendThanks(thankMeal, member.id)}
          onClose={() => { if (!busy) setThankMeal(null); }}
        />
      )}
    </div>
  );
}
