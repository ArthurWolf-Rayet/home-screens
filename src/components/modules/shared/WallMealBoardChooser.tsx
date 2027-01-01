'use client';

import { useCallback, useMemo, useState } from 'react';
import { Check, Snowflake, X } from 'lucide-react';
import type {
  MealBoardEffort, MealBoardState, MealSettings, MealSlotType, PlannedMeal, SavedMeal, TimeFormat,
} from '@/types/config';
import { useFormattingLocale, useTranslate } from '@/i18n';
import { displayFetch } from '@/lib/display-fetch';
import { grownUpFetch, isGrownUpCancelled } from '@/lib/grown-up-client';
import { sendBoardChange, type MealBoardChange } from '@/lib/meal-client';
import {
  boardMarkFor, boardThawItems, isBoardPickableMeal, mealBoardPlanLists, suggestBoardList, whatsInIt,
  type BoardThawItem, type BoardSuggestion, type CameHomeFacts, type MealBoardPlanRow,
} from '@/lib/meal-board';
import {
  SLOT_ORDER, SLOT_TIME_PRESETS, formatMealTime, formatShortDayMonth, mealSlotLabel,
} from '@/lib/meal-constants';
import { FMP_WALL_VARS, useMealOverlayTheme } from './MealRecipeContext';
import { useWallOverlayScale } from './useWallOverlayScale';
import { WallChoiceChips } from './WallChoiceChips';
import { WallOverlay } from './WallOverlay';
import { wallPressProps } from './wallPress';

const HEADER_FONT = "var(--font-dm-serif), 'DM Serif Display', Georgia, serif";

/** Send one board change from a wall, asking for the grown-up code when the household wants it. */
export function useBoardSend(): (body: MealBoardChange) => Promise<'done' | 'cancelled' | 'failed'> {
  const t = useTranslate('modules');
  const why = t('meal-planner.menu.codeWhy');
  return useCallback(async (body) => {
    try {
      await sendBoardChange(grownUpFetch(displayFetch, why), body);
      return 'done';
    } catch (err) {
      return isGrownUpCancelled(err) ? 'cancelled' : 'failed';
    }
  }, [why]);
}

/**
 * When things that came home frozen have to come out of the freezer, for the
 * chosen block and the chooser. A ticked ingredient says "Taken out" and the
 * instruction goes away.
 */
export function BoardThawLines({
  items,
  timeFormat,
  interactive,
  onToggle,
  compact = false,
  pendingKey,
}: {
  items: BoardThawItem[];
  timeFormat: TimeFormat;
  /** Ticks can be made at the wall. */
  interactive: boolean;
  onToggle?: (key: string) => void;
  compact?: boolean;
  /** The ingredient whose tick is on its way to the hub. */
  pendingKey?: string | null;
}) {
  const t = useTranslate('modules');
  const locale = useFormattingLocale();
  if (items.length === 0) return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? '0.12em' : '0.2em' }} data-testid="board-thaw">
      {items.map((item) => {
        const out = item.outAt ? formatMealTime(item.outAt, timeFormat, locale) : '';
        let text: string;
        if (item.takenOut) text = t('meal-planner.board.thaw.done', { name: item.name });
        else if (!item.servingTime) text = t('meal-planner.board.thaw.noTime', { name: item.name });
        else if (item.late) text = t('meal-planner.board.thaw.late', { name: item.name, time: out });
        else if (item.dayBefore) text = t('meal-planner.board.thaw.dayBefore', { name: item.name, time: out });
        else text = t('meal-planner.board.thaw.takeOut', { name: item.name, time: out });
        const tone = item.takenOut ? 'muted' : item.late ? 'warn' : 'info';
        return (
          <div
            key={item.key}
            data-testid="board-thaw-item"
            data-tone={tone}
            style={{
              display: 'flex', alignItems: 'center', gap: '0.35em',
              fontSize: compact ? '0.58em' : '0.78em',
              opacity: item.takenOut ? 0.55 : 1,
              color: tone === 'warn' ? '#b45309' : undefined,
            }}
          >
            {interactive && onToggle ? (
              <button
                type="button"
                {...wallPressProps}
                aria-pressed={item.takenOut}
                disabled={pendingKey === item.key}
                onClick={() => onToggle(item.key)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '0.3em',
                  border: `1px solid ${item.takenOut ? 'currentColor' : 'rgba(128,128,128,0.5)'}`,
                  borderRadius: 999, padding: '0.1em 0.55em', minHeight: 30, font: 'inherit', fontSize: '0.92em',
                  background: 'transparent', color: 'inherit', cursor: 'pointer', flexShrink: 0,
                }}
              >
                {item.takenOut ? <Check size="0.95em" aria-hidden="true" /> : <Snowflake size="0.95em" aria-hidden="true" />}
                {t('meal-planner.board.thaw.tick', { name: item.name })}
              </button>
            ) : (
              <Snowflake size="0.95em" aria-hidden="true" style={{ flexShrink: 0 }} />
            )}
            <span>{text}</span>
          </div>
        );
      })}
    </div>
  );
}

/** The "Use first" / "Use by Tue" lines a dish shows, from its mark and what came home. */
export function BoardMarkBadges({
  meal,
  board,
  facts,
  compact = false,
}: {
  meal: SavedMeal;
  board: MealBoardState;
  facts: CameHomeFacts;
  compact?: boolean;
}) {
  const t = useTranslate('modules');
  const locale = useFormattingLocale();
  const mark = boardMarkFor(meal, board, facts);
  if (!mark.useFirst && !mark.useBy) return null;
  return (
    <span style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.35em', fontSize: compact ? '0.55em' : '0.72em' }}>
      {mark.useFirst && (
        <span
          data-testid="board-use-first"
          style={{
            borderRadius: 999, padding: '0.05em 0.55em', fontWeight: 700,
            background: 'rgba(217, 119, 6, 0.14)', color: '#b45309', whiteSpace: 'nowrap',
          }}
        >
          {t('meal-planner.board.useFirst')}
        </span>
      )}
      {mark.useBy && (
        <span
          data-testid="board-use-by"
          style={{ borderRadius: 999, padding: '0.05em 0.55em', background: 'rgba(128,128,128,0.14)', whiteSpace: 'nowrap' }}
        >
          {t('meal-planner.board.useBy', { day: formatShortDayMonth(mark.useBy, locale) })}
        </span>
      )}
    </span>
  );
}

interface BoardChooserProps {
  settings: MealSettings;
  timeFormat: TimeFormat;
  savedMeals: SavedMeal[];
  /** The whole plan: the chooser offers the meals still on it. */
  plan: PlannedMeal[];
  board: MealBoardState;
  facts: CameHomeFacts;
  todayISO: string;
  nowMinutes: number;
  initialSlot?: MealSlotType;
  /** Ask for a serving time for the meal already chosen in this slot. */
  timeFor?: MealSlotType;
  onClose: () => void;
}

type PickablePlanRow = MealBoardPlanRow & { meal: SavedMeal };

function isPickableRow(row: MealBoardPlanRow): row is PickablePlanRow {
  return !!row.meal && isBoardPickableMeal(row.meal);
}

interface PendingPick {
  row: PickablePlanRow;
  /** The time picked for a meal whose slot has no usual serving time. */
  time?: string;
  mode: 'time' | 'late';
}

/**
 * The chooser a wall's meal board opens: today's meal times at the top, then
 * the two lists with what each dish is made of, its "Use first" marks and
 * what has to come out of the freezer. Suggests a list (never blocks the
 * other), asks for a serving time when it is needed to thaw something, and
 * warns when the time to take something out has passed.
 */
export function WallMealBoardChooser({
  settings, timeFormat, savedMeals, plan, board, facts, todayISO, nowMinutes, initialSlot, timeFor, onClose,
}: BoardChooserProps) {
  const t = useTranslate('modules');
  const tCore = useTranslate('core');
  const locale = useFormattingLocale();
  const { P, landscape } = useWallOverlayScale();
  const { panelStyle } = useMealOverlayTheme();
  const send = useBoardSend();
  const slots = useMemo(() => SLOT_ORDER.filter((s) => settings.enabledSlots.includes(s)), [settings.enabledSlots]);
  const [slot, setSlot] = useState<MealSlotType>(() => {
    if (timeFor) return timeFor;
    if (initialSlot && slots.includes(initialSlot)) return initialSlot;
    return slots.find((s) => !board.chosen.some((c) => c.date === todayISO && c.slot === s)) ?? slots[0] ?? 'dinner';
  });
  // Only the meals still on the plan, over every planned week; today's other
  // meal times count too, the one being changed does not.
  const lists = useMemo(
    () => mealBoardPlanLists(board, plan, savedMeals, slots, todayISO, settings.weekStartDay, facts, {
      includeToday: true, skipTodaySlot: slot,
    }),
    [board, plan, savedMeals, slots, todayISO, settings.weekStartDay, facts, slot],
  );
  const suggestion = useMemo<BoardSuggestion | null>(
    () => suggestBoardList(lists, board.aims, board.lastPicked),
    [lists, board.aims, board.lastPicked],
  );
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingPick | null>(null);
  const [pickedTime, setPickedTime] = useState<string>(() => settings.defaultSlotTimes[slot] ?? SLOT_TIME_PRESETS[slot][0]);
  const [note, setNote] = useState<string | null>(null);

  const run = async (body: MealBoardChange, after?: () => void) => {
    if (busy) return;
    setBusy(true);
    const result = await send(body);
    setBusy(false);
    if (result === 'cancelled') return;
    if (result === 'failed') {
      setNote(t('meal-planner.board.problem.failed'));
      return;
    }
    after?.();
    onClose();
  };

  const thawFor = (meal: SavedMeal, targetSlot: MealSlotType): BoardThawItem[] => boardThawItems({
    meal, choice: { date: todayISO, slot: targetSlot, mealId: meal.id }, slot: targetSlot,
    settings, facts, todayISO, nowMinutes,
  });

  const pick = (row: PickablePlanRow) => {
    setNote(null);
    const thaw = thawFor(row.meal, slot);
    const hasFrozen = thaw.length > 0;
    const late = thaw.some((i) => i.late);
    const serving = settings.defaultSlotTimes[slot];
    if (hasFrozen && !serving) {
      setPickedTime(SLOT_TIME_PRESETS[slot][0]);
      setPending({ row, mode: 'time' });
      return;
    }
    if (hasFrozen && late) {
      setPending({ row, mode: 'late' });
      return;
    }
    void run({ action: 'choose', date: todayISO, slot, mealId: row.meal.id, effort: row.effort });
  };

  const confirmPendingTime = () => {
    if (!pending) return;
    const time = pickedTime;
    const row = pending.row;
    // With a picked serving time, check whether the thaw time has passed.
    const thaw = boardThawItems({
      meal: row.meal, choice: { date: todayISO, slot, mealId: row.meal.id, time }, slot,
      settings: { ...settings, defaultSlotTimes: { ...settings.defaultSlotTimes, [slot]: time } },
      facts, todayISO, nowMinutes,
    });
    if (thaw.some((i) => i.late)) {
      setPending({ row, time, mode: 'late' });
      return;
    }
    void run({ action: 'choose', date: todayISO, slot, mealId: row.meal.id, effort: row.effort, time });
  };

  const submitTimeFor = () => {
    if (!timeFor) return;
    void run({ action: 'setTime', date: todayISO, slot: timeFor, time: pickedTime });
  };

  const title = timeFor
    ? t('meal-planner.board.chooser.timeTitle', { slot: mealSlotLabel(settings, timeFor, t) })
    : t('meal-planner.board.chooser.title');

  const closeButton = (
    <button
      type="button"
      {...wallPressProps}
      data-testid="meal-board-chooser-close"
      aria-label={tCore('actions.close')}
      onClick={onClose}
      style={{
        width: P(84), height: P(84), borderRadius: '50%', border: 0, padding: 0, flexShrink: 0, cursor: 'pointer',
        background: 'var(--fmp-border-sub)', color: 'var(--fmp-text-2)', display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
    >
      <X size={P(42)} aria-hidden="true" />
    </button>
  );

  const timePresets = SLOT_TIME_PRESETS[slot];

  const renderRow = (row: PickablePlanRow) => {
    const what = whatsInIt(row.meal);
    return (
      <div
        key={row.meal.id}
        data-testid="board-chooser-row"
        data-meal-id={row.meal.id}
        style={{
          display: 'flex', alignItems: 'center', gap: P(18), padding: `${P(16)}px ${P(20)}px`,
          borderRadius: P(22), border: '1px solid var(--fmp-border)', background: 'var(--fmp-surface)',
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: P(30), fontWeight: 700, color: 'var(--fmp-text)', lineHeight: 1.2 }}>{row.meal.name}</div>
          <div style={{ fontSize: P(22), color: 'var(--fmp-text-2)', marginTop: P(4), lineHeight: 1.3 }}>
            {formatShortDayMonth(row.date, locale)} · {mealSlotLabel(settings, row.slot, t)}
          </div>
          {what && (
            <div style={{ fontSize: P(22), color: 'var(--fmp-text-2)', marginTop: P(4), lineHeight: 1.3 }}>{what}</div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: P(10), marginTop: P(6) }}>
            <BoardMarkBadges meal={row.meal} board={board} facts={facts} />
          </div>
          <BoardThawLines items={thawFor(row.meal, slot)} timeFormat={timeFormat} interactive={false} compact />
        </div>
        <button
          type="button"
          {...wallPressProps}
          data-testid="board-chooser-pick"
          disabled={busy}
          onClick={() => pick(row)}
          aria-label={t('meal-planner.board.chooseMealAria', { meal: row.meal.name, slot: mealSlotLabel(settings, slot, t) })}
          style={{
            flexShrink: 0, minHeight: Math.max(44, P(70)), padding: `0 ${P(26)}px`, borderRadius: 999, border: 0,
            font: 'inherit', fontSize: P(26), fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
            background: 'var(--fmp-accent)', color: 'var(--fmp-on-accent, #fff)', opacity: busy ? 0.6 : 1,
          }}
        >
          {t('meal-planner.board.choose')}
        </button>
      </div>
    );
  };

  const renderList = (effort: MealBoardEffort) => {
    const rows = lists[effort].filter(isPickableRow);
    const name = t(`meal-planner.board.effort.${effort}`);
    const aim = board.aims[effort];
    return (
      <section style={{ display: 'flex', flexDirection: 'column', gap: P(12) }} data-testid={`board-chooser-${effort}`}>
        <h3 style={{ margin: 0, display: 'flex', alignItems: 'baseline', gap: P(12), fontSize: P(32), fontWeight: 700, color: 'var(--fmp-text)' }}>
          <span>{name}</span>
          <span style={{ fontSize: P(22), fontWeight: 500, color: 'var(--fmp-text-3)' }}>
            {aim > 0 ? t('meal-planner.board.countOfAim', { count: rows.length, aim }) : t('meal-planner.board.count', { count: rows.length })}
          </span>
          {suggestion?.effort === effort && (
            <span style={{ fontSize: P(20), fontWeight: 700, color: 'var(--fmp-accent)' }}>
              {t('meal-planner.board.suggested')}
            </span>
          )}
        </h3>
        {rows.length === 0 ? (
          <p style={{ margin: 0, fontSize: P(24), color: 'var(--fmp-text-3)' }}>{t('meal-planner.board.listEmpty')}</p>
        ) : rows.map((row) => renderRow(row))}
      </section>
    );
  };

  const suggestionLine = suggestion
    ? suggestion.reason === 'use-first'
      ? t('meal-planner.board.suggest.useFirst')
      : suggestion.reason === 'aim'
        ? t('meal-planner.board.suggest.aim', { list: t(`meal-planner.board.effort.${suggestion.effort}`) })
        : t('meal-planner.board.suggest.turn', { list: t(`meal-planner.board.effort.${suggestion.effort}`) })
    : null;

  const slotChips = !timeFor && slots.length > 0 ? (
    <WallChoiceChips
      P={P}
      label={t('meal-planner.menu.whichMeal')}
      testId="meal-board-chooser-slots"
      options={slots.map((s) => ({ value: s, label: mealSlotLabel(settings, s, t) }))}
      value={slot}
      onChange={(next) => { setSlot(next); setPending(null); setNote(null); setPickedTime(settings.defaultSlotTimes[next] ?? SLOT_TIME_PRESETS[next][0]); }}
    />
  ) : undefined;

  const pendingView = pending ? (
    <div data-testid="meal-board-chooser-pending" style={{ display: 'flex', flexDirection: 'column', gap: P(18) }}>
      <div style={{ fontSize: P(28), fontWeight: 700, color: 'var(--fmp-text)' }}>{pending.row.meal.name}</div>
      {pending.mode === 'time' ? (
        <>
          <p style={{ margin: 0, fontSize: P(24), color: 'var(--fmp-text-2)' }}>
            {t('meal-planner.board.chooser.askTime', { slot: mealSlotLabel(settings, slot, t) })}
          </p>
          <WallChoiceChips
            P={P}
            label={t('meal-planner.board.chooser.timeLabel')}
            options={timePresets.map((time) => ({ value: time, label: formatMealTime(time, timeFormat, locale) }))}
            value={pickedTime}
            onChange={setPickedTime}
          />
          <div style={{ display: 'flex', gap: P(14), flexWrap: 'wrap' }}>
            <button
              type="button"
              {...wallPressProps}
              data-testid="meal-board-chooser-confirm-time"
              disabled={busy}
              onClick={confirmPendingTime}
              style={{ minHeight: Math.max(44, P(72)), padding: `0 ${P(28)}px`, borderRadius: 999, border: 0, font: 'inherit', fontSize: P(26), fontWeight: 700, background: 'var(--fmp-accent)', color: 'var(--fmp-on-accent, #fff)', cursor: 'pointer' }}
            >
              {t('meal-planner.board.chooser.useTime', { time: formatMealTime(pickedTime, timeFormat, locale) })}
            </button>
            <button
              type="button"
              {...wallPressProps}
              disabled={busy}
              onClick={() => setPending(null)}
              style={{ minHeight: Math.max(44, P(72)), padding: `0 ${P(28)}px`, borderRadius: 999, border: '1px solid var(--fmp-border)', background: 'transparent', color: 'var(--fmp-text)', font: 'inherit', fontSize: P(26), fontWeight: 600, cursor: 'pointer' }}
            >
              {tCore('actions.cancel')}
            </button>
          </div>
        </>
      ) : (
        <>
          <p style={{ margin: 0, fontSize: P(24), color: 'var(--fmp-text-2)' }}>
            {pending.time
              ? t('meal-planner.board.chooser.lateWithTime', { name: pending.row.meal.name, time: formatMealTime(pending.time, timeFormat, locale) })
              : t('meal-planner.board.chooser.late')}
          </p>
          <div style={{ display: 'flex', gap: P(14), flexWrap: 'wrap' }}>
            <button
              type="button"
              {...wallPressProps}
              data-testid="meal-board-chooser-anyway"
              disabled={busy}
              onClick={() => void run({
                action: 'choose', date: todayISO, slot, mealId: pending.row.meal.id, effort: pending.row.effort,
                ...(pending.time ? { time: pending.time } : {}),
              })}
              style={{ minHeight: Math.max(44, P(72)), padding: `0 ${P(28)}px`, borderRadius: 999, border: 0, font: 'inherit', fontSize: P(26), fontWeight: 700, background: 'var(--fmp-accent)', color: 'var(--fmp-on-accent, #fff)', cursor: 'pointer' }}
            >
              {t('meal-planner.board.chooser.chooseAnyway')}
            </button>
            <button
              type="button"
              {...wallPressProps}
              disabled={busy}
              onClick={() => setPending(null)}
              style={{ minHeight: Math.max(44, P(72)), padding: `0 ${P(28)}px`, borderRadius: 999, border: '1px solid var(--fmp-border)', background: 'transparent', color: 'var(--fmp-text)', font: 'inherit', fontSize: P(26), fontWeight: 600, cursor: 'pointer' }}
            >
              {tCore('actions.cancel')}
            </button>
          </div>
        </>
      )}
    </div>
  ) : null;

  const timeForView = timeFor ? (
    <div data-testid="meal-board-chooser-time" style={{ display: 'flex', flexDirection: 'column', gap: P(18) }}>
      <p style={{ margin: 0, fontSize: P(24), color: 'var(--fmp-text-2)' }}>
        {t('meal-planner.board.chooser.askTime', { slot: mealSlotLabel(settings, timeFor, t) })}
      </p>
      <WallChoiceChips
        P={P}
        label={t('meal-planner.board.chooser.timeLabel')}
        options={SLOT_TIME_PRESETS[timeFor].map((time) => ({ value: time, label: formatMealTime(time, timeFormat, locale) }))}
        value={pickedTime}
        onChange={setPickedTime}
      />
      <div>
        <button
          type="button"
          {...wallPressProps}
          data-testid="meal-board-chooser-set-time"
          disabled={busy}
          onClick={submitTimeFor}
          style={{ minHeight: Math.max(44, P(72)), padding: `0 ${P(28)}px`, borderRadius: 999, border: 0, font: 'inherit', fontSize: P(26), fontWeight: 700, background: 'var(--fmp-accent)', color: 'var(--fmp-on-accent, #fff)', cursor: 'pointer' }}
        >
          {t('meal-planner.board.chooser.saveTime')}
        </button>
      </div>
    </div>
  ) : null;

  return (
    <WallOverlay
      label={title}
      testId="meal-board-chooser"
      onClose={onClose}
      autoCloseMs={60_000}
      paused={busy || !!pending}
      scrim="rgba(0,0,0,0.5)"
    >
      <div
        className="fmp-root"
        onClick={(e) => e.stopPropagation()}
        style={{
          ...panelStyle,
          ...FMP_WALL_VARS,
          position: 'absolute', left: 0, right: 0, bottom: 0, height: landscape ? '92%' : '88%',
          borderRadius: `${P(44)}px ${P(44)}px 0 0`, boxShadow: '0 -20px 60px rgba(0,0,0,0.4)',
          display: 'flex', flexDirection: 'column',
        }}
      >
        <div style={{ padding: `${P(20)}px 0 0`, flexShrink: 0 }}>
          <div style={{ width: P(96), height: P(10), borderRadius: P(5), background: 'var(--fmp-border)', margin: '0 auto' }} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: P(16), padding: `${P(18)}px ${P(32)}px ${P(8)}px`, flexShrink: 0 }}>
          <h2 style={{ margin: 0, flex: 1, minWidth: 0, fontFamily: HEADER_FONT, fontSize: P(44), fontWeight: 700, color: 'var(--fmp-text)' }}>
            {title}
          </h2>
          {closeButton}
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: `${P(8)}px ${P(32)}px ${P(40)}px`, display: 'flex', flexDirection: 'column', gap: P(20) }}>
          {slotChips}
          {note && (
            <div role="alert" style={{ fontSize: P(24), color: '#b45309' }}>{note}</div>
          )}
          {pendingView ?? timeForView ?? (
            <>
              {suggestionLine && (
                <p data-testid="meal-board-chooser-suggestion" style={{ margin: 0, fontSize: P(25), color: 'var(--fmp-text-2)' }}>
                  {suggestionLine}
                </p>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: landscape ? '1fr 1fr' : '1fr', gap: P(24) }}>
                {renderList('easy')}
                {renderList('effort')}
              </div>
            </>
          )}
        </div>
      </div>
    </WallOverlay>
  );
}
