'use client';

import { useMemo, useState } from 'react';
import { Check, UtensilsCrossed } from 'lucide-react';
import type {
  MealBoardEffort, MealBoardState, MealPlannerConfig, MealSettings, MealSlotType, PlannedMeal, SavedMeal, TimeFormat,
} from '@/types/config';
import { TEXT_OPACITY, DIVIDER, ink } from '@/lib/constants';
import {
  SLOT_META, SLOT_ORDER, formatMealTime, formatShortDayMonth, getLocalizedDayNames, mealSlotLabel, resolvePlannedMealTime,
} from '@/lib/meal-constants';
import {
  boardSlotAt, boardThanksAt, boardThawItems, mealBoardPlanLists, whatsInIt,
} from '@/lib/meal-board';
import { isoWeekday } from '@/lib/iso-date';
import { withAlpha } from '@/lib/hex-color';
import { useFormattingLocale, useTranslate } from '@/i18n';
import MealPicture from '@/components/meals/MealPicture';
import { MealTapTarget, type RecipeTapMode } from '../shared/MealTapTarget';
import { useCameHomeFacts } from '@/hooks/useCameHomeFacts';
import { useFamilyData } from '@/hooks/useFamilyData';
import { BoardMarkBadges, BoardThawLines, WallMealBoardChooser, useBoardSend } from '../shared/WallMealBoardChooser';
import { WallMealThanksDialog } from '../shared/WallMealThanksDialog';
import { wallPressProps } from '../shared/wallPress';

interface BoardViewProps {
  config: MealPlannerConfig;
  settings: MealSettings;
  timeFormat: TimeFormat;
  savedMeals: SavedMeal[];
  /** The whole plan: a plan entry for today fills the chosen block by default. */
  plan: PlannedMeal[];
  /** The seven days of this week, in the household's week. */
  weekDates: string[];
  board: MealBoardState;
  todayISO: string;
  nowMinutes: number;
  recipeTapMode: RecipeTapMode;
  /** A display with taps on. */
  interactive: boolean;
  /** The wall may change the board (taps on and "Plan meals on the wall"). */
  wallPlan: boolean;
}

type ChooserState = { slot?: MealSlotType; timeFor?: MealSlotType } | null;
type ThankMeal = { slot: MealSlotType; name: string; mealId?: string };

/**
 * The meal board card: today's meals at the top (Lunch and Dinner from
 * today's plan by default, with Change, Confirm and Send thanks to chef),
 * then this week's planned meals in two lists, Easy and Effort, from each
 * recipe's difficulty. A tap on a dish opens its recipe; Change opens the
 * chooser for another meal.
 */
export function BoardView({
  config, settings, timeFormat, savedMeals, plan, weekDates, board, todayISO, nowMinutes,
  recipeTapMode, interactive, wallPlan,
}: BoardViewProps) {
  const t = useTranslate('modules');
  const locale = useFormattingLocale();
  const facts = useCameHomeFacts();
  const send = useBoardSend();
  const { members, loaded: rosterLoaded, error: rosterError } = useFamilyData();
  const roster: 'loading' | 'ready' | 'failed' = rosterLoaded ? 'ready' : rosterError ? 'failed' : 'loading';
  const [chooser, setChooser] = useState<ChooserState>(null);
  const [thankMeal, setThankMeal] = useState<ThankMeal | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const canChange = interactive && wallPlan;
  const showEmoji = config.showEmoji ?? true;
  const accent = config.accentColor || '#f59e0b';

  const slots = useMemo(
    () => SLOT_ORDER.filter((slot) => settings.enabledSlots.includes(slot)),
    [settings.enabledSlots],
  );
  const dayNames = useMemo(() => getLocalizedDayNames(locale, 'short'), [locale]);
  const lists = useMemo(
    () => mealBoardPlanLists(board, plan, savedMeals, slots, todayISO, settings.weekStartDay, facts),
    [board, plan, savedMeals, slots, todayISO, settings.weekStartDay, facts],
  );

  const run = async (body: Parameters<ReturnType<typeof useBoardSend>>[0], key?: string) => {
    setNotice(null);
    setPendingKey(key ?? null);
    const result = await send(body);
    setPendingKey(null);
    if (result === 'failed') setNotice(t('meal-planner.board.problem.failed'));
    return result;
  };

  const openChooser = (state: ChooserState) => {
    if (!canChange) return;
    setNotice(null);
    setChooser(state ?? {});
  };

  const renderSlot = (slot: MealSlotType) => {
    const meta = SLOT_META[slot];
    const label = mealSlotLabel(settings, slot, t);
    const slotMeal = boardSlotAt(board, todayISO, slot, plan, savedMeals, settings.weekStartDay);
    const thank = boardThanksAt(board, todayISO, slot);
    const choiceTime = slotMeal
      ? slotMeal.choice?.time ?? resolvePlannedMealTime(slotMeal.planned, slot, settings.defaultSlotTimes)
      : undefined;
    const thaw = slotMeal?.meal
      ? boardThawItems({
          meal: slotMeal.meal,
          choice: slotMeal.choice ?? {
            date: todayISO, slot, mealId: slotMeal.meal.id,
            ...(slotMeal.planned?.time ? { time: slotMeal.planned.time } : {}),
          },
          slot, settings, facts, todayISO, nowMinutes,
        })
      : [];

    return (
      <div
        key={slot}
        data-testid="board-chosen-slot"
        data-slot={slot}
        className="flex flex-col rounded-lg overflow-hidden"
        style={{ backgroundColor: slotMeal ? meta.bg : ink(0.02), borderLeft: `3px solid ${withAlpha(meta.color, slotMeal ? 0.8 : 0.25)}` }}
      >
        <div className="px-3 pt-2 pb-0.5 uppercase tracking-[0.15em] font-semibold flex items-center gap-2" style={{ fontSize: '0.5em', color: meta.color, opacity: slotMeal ? 1 : 0.75 }}>
          <span>{label}</span>
          {slotMeal?.fromPlan && (
            <span className="rounded-full px-1.5 py-px tracking-normal font-medium" style={{ backgroundColor: withAlpha(meta.color, 0.14), fontSize: '0.9em' }}>
              {t('meal-planner.board.fixed')}
            </span>
          )}
          {choiceTime && <span className="normal-case tracking-normal font-medium" style={{ opacity: TEXT_OPACITY.secondary }}>{formatMealTime(choiceTime, timeFormat, locale)}</span>}
        </div>
        <div className="px-3 pb-2 pt-0.5 flex flex-col gap-1">
          {slotMeal ? (
            <>
              <div className="flex items-start gap-2">
                {slotMeal.meal ? (
                  <MealTapTarget meal={slotMeal.meal} mode={recipeTapMode} serving={{ date: todayISO, slot }} className="flex items-center gap-2 flex-1 min-w-0">
                    {showEmoji && <MealPicture meal={slotMeal.meal} photoSize="1.8em" className="shrink-0" emojiStyle={{ fontSize: '1.2em' }} />}
                    <span className="flex flex-col min-w-0">
                      <span className="font-semibold truncate" style={{ fontSize: '0.95em' }}>{slotMeal.name}</span>
                      {whatsInIt(slotMeal.meal) && (
                        <span className="truncate" style={{ fontSize: '0.6em', opacity: TEXT_OPACITY.secondary }}>{whatsInIt(slotMeal.meal)}</span>
                      )}
                    </span>
                  </MealTapTarget>
                ) : (
                  <span className="font-semibold truncate flex-1 min-w-0" style={{ fontSize: '0.95em' }}>{slotMeal.name}</span>
                )}
              </div>
              {slotMeal.meal && <BoardMarkBadges meal={slotMeal.meal} board={board} facts={facts} />}
              <BoardThawLines
                items={thaw}
                timeFormat={timeFormat}
                interactive={canChange}
                pendingKey={pendingKey}
                onToggle={(key) => void run({ action: 'takenOut', date: todayISO, slot, item: key }, key)}
              />
              {canChange && (
                <div className="flex flex-wrap items-center gap-1.5" style={{ fontSize: '0.6em' }}>
                  <button
                    type="button"
                    {...wallPressProps}
                    data-testid="board-confirm"
                    aria-pressed={slotMeal.confirmed}
                    disabled={pendingKey !== null}
                    onClick={() => void run({ action: 'confirm', date: todayISO, slot, mealId: slotMeal.key, confirmed: !slotMeal.confirmed })}
                    className="rounded-full px-2 py-1 font-semibold inline-flex items-center gap-1"
                    style={{ border: 0, background: meta.color, color: '#fff', cursor: 'pointer', font: 'inherit', fontSize: '1em', minHeight: 32 }}
                  >
                    <Check size="1em" aria-hidden="true" />
                    {t(slotMeal.confirmed ? 'meal-planner.board.confirmed' : 'meal-planner.board.confirm')}
                  </button>
                  <button
                    type="button"
                    {...wallPressProps}
                    data-testid="board-change"
                    onClick={() => openChooser({ slot })}
                    className="rounded-full px-2 py-1 font-semibold"
                    style={{ border: `1px solid ${withAlpha(meta.color, 0.4)}`, background: 'transparent', color: meta.color, cursor: 'pointer', font: 'inherit', fontSize: '1em', minHeight: 32 }}
                  >
                    {t('meal-planner.board.change')}
                  </button>
                  <button
                    type="button"
                    {...wallPressProps}
                    data-testid="board-cooked"
                    disabled={pendingKey !== null}
                    onClick={() => {
                      setNotice(null);
                      setThankMeal({ slot, name: slotMeal.name, ...(slotMeal.meal ? { mealId: slotMeal.meal.id } : {}) });
                    }}
                    className="rounded-full px-2 py-1 font-semibold"
                    style={{ border: `1px solid ${withAlpha(meta.color, 0.4)}`, background: 'transparent', color: meta.color, cursor: 'pointer', font: 'inherit', fontSize: '1em', minHeight: 32 }}
                  >
                    {t('meal-planner.board.cooked')}
                  </button>
                  {thaw.some((i) => !i.takenOut && !i.servingTime) && (
                    <button
                      type="button"
                      {...wallPressProps}
                      data-testid="board-set-time"
                      onClick={() => openChooser({ timeFor: slot })}
                      className="rounded-full px-2 py-1 font-semibold"
                      style={{ border: `1px solid ${withAlpha(meta.color, 0.4)}`, background: 'transparent', color: meta.color, cursor: 'pointer', font: 'inherit', fontSize: '1em', minHeight: 32 }}
                    >
                      {t('meal-planner.board.setTime')}
                    </button>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <span
                data-testid={thank ? 'board-thanks' : undefined}
                className={thank ? undefined : 'italic'}
                style={{ fontSize: '0.7em', opacity: thank ? 0.75 : 0.45 }}
              >
                {thank
                  ? t('meal-planner.board.thanked', { member: thank.memberName, meal: thank.mealName })
                  : t('meal-planner.board.nothingChosen')}
              </span>
              {canChange && (
                <button
                  type="button"
                  {...wallPressProps}
                  data-testid="board-choose"
                  onClick={() => openChooser({ slot })}
                  className="rounded-full px-2.5 py-1 font-semibold shrink-0"
                  style={{ border: 0, background: meta.color, color: '#fff', cursor: 'pointer', font: 'inherit', fontSize: '0.6em', minHeight: 34 }}
                >
                  {t('meal-planner.board.choose')}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderList = (effort: MealBoardEffort) => {
    const rows = lists[effort];
    return (
      <section
        data-testid={`board-list-${effort}`}
        className="flex flex-col min-h-0 rounded-lg"
        style={{ background: ink(0.02), borderTop: `2px solid ${withAlpha(accent, 0.5)}` }}
      >
        <h3 className="flex items-baseline gap-1.5 px-2 pt-1.5 pb-1 shrink-0" style={{ fontSize: '0.68em', fontWeight: 700 }}>
          <span>{t(`meal-planner.board.effort.${effort}`)}</span>
          <span style={{ fontWeight: 500, opacity: TEXT_OPACITY.secondary }}>
            {t('meal-planner.board.planned', { count: rows.length })}
          </span>
        </h3>
        <div className="flex flex-col gap-1 px-1.5 pb-1.5 min-h-0" style={{ overflowY: 'auto' }}>
          {rows.length === 0 ? (
            <p className="italic px-0.5" style={{ fontSize: '0.62em', opacity: TEXT_OPACITY.tertiary }}>
              {t('meal-planner.board.listEmpty')}
            </p>
          ) : rows.map((row) => (
            <div
              key={`${row.date}|${row.slot}`}
              data-testid="board-list-row"
              className="flex items-center gap-1.5 rounded-md px-1.5 py-1"
              style={{ background: row.useFirst ? 'rgba(217, 119, 6, 0.10)' : 'transparent', borderBottom: `1px solid ${DIVIDER.subtle}` }}
            >
              {row.meal ? (
                <MealTapTarget meal={row.meal} mode={recipeTapMode} className="flex items-center gap-1.5 flex-1 min-w-0">
                  {showEmoji && <MealPicture meal={row.meal} photoSize="1.3em" className="shrink-0" emojiStyle={{ fontSize: '1em' }} />}
                  <span className="flex flex-col min-w-0">
                    <span className="truncate font-medium" style={{ fontSize: '0.78em' }}>{row.name}</span>
                    <span className="truncate" style={{ fontSize: '0.55em', opacity: TEXT_OPACITY.secondary }}>
                      {weekDates.includes(row.date) ? dayNames[isoWeekday(row.date)] : formatShortDayMonth(row.date, locale)} · {mealSlotLabel(settings, row.slot, t)}
                    </span>
                    <BoardMarkBadges meal={row.meal} board={board} facts={facts} compact />
                  </span>
                </MealTapTarget>
              ) : (
                <span className="flex flex-col min-w-0 flex-1">
                  <span className="truncate font-medium" style={{ fontSize: '0.78em' }}>{row.name}</span>
                  <span className="truncate" style={{ fontSize: '0.55em', opacity: TEXT_OPACITY.secondary }}>
                    {weekDates.includes(row.date) ? dayNames[isoWeekday(row.date)] : formatShortDayMonth(row.date, locale)} · {mealSlotLabel(settings, row.slot, t)}
                  </span>
                </span>
              )}
            </div>
          ))}
        </div>
      </section>
    );
  };

  return (
    <div className="flex flex-col h-full gap-2">
      {notice && (
        <div role="alert" style={{ fontSize: '0.62em', color: '#b45309' }}>{notice}</div>
      )}
      <div className="flex flex-col gap-1.5 shrink-0" data-testid="board-chosen">
        {slots.map(renderSlot)}
      </div>
      {savedMeals.length === 0 && plan.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-1 text-center" style={{ opacity: 0.5 }}>
          <UtensilsCrossed size="2em" aria-hidden="true" />
          <p style={{ fontSize: '0.7em' }}>{t('meal-planner.board.noMeals')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 flex-1 min-h-0">
          {renderList('easy')}
          {renderList('effort')}
        </div>
      )}
      {chooser && (
        <WallMealBoardChooser
          settings={settings}
          timeFormat={timeFormat}
          savedMeals={savedMeals}
          plan={plan}
          board={board}
          facts={facts}
          todayISO={todayISO}
          nowMinutes={nowMinutes}
          initialSlot={chooser.slot}
          timeFor={chooser.timeFor}
          onClose={() => setChooser(null)}
        />
      )}
      {thankMeal && (
        <WallMealThanksDialog
          mealName={thankMeal.name}
          members={members}
          roster={roster}
          busy={pendingKey !== null}
          error={notice}
          onPick={async (member) => {
            const result = await run({
              action: 'cook',
              date: todayISO,
              slot: thankMeal.slot,
              memberId: member.id,
              mealName: thankMeal.name,
              ...(thankMeal.mealId ? { mealId: thankMeal.mealId } : {}),
            }, 'thanks');
            if (result === 'done') {
              setThankMeal(null);
              setNotice(null);
            }
          }}
          onClose={() => {
            if (pendingKey !== null) return;
            setThankMeal(null);
            setNotice(null);
          }}
        />
      )}
    </div>
  );
}
