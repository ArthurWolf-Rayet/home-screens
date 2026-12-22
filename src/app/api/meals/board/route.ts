import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import type { MealBoardEffort, MealBoardState, MealSlotType } from '@/types/config';
import { withDisplayAuth, parseJsonBody, isValidISODate, SMALL_BODY_BYTES } from '@/lib/api-utils';
import { hasEditorSession } from '@/lib/auth';
import { readConfig } from '@/lib/config';
import { readFamilyData } from '@/lib/family-data';
import { requireGrownUp } from '@/lib/grown-up-gate';
import { householdToday } from '@/lib/household-day';
import { readMealData, updateMealData } from '@/lib/meal-data';
import { mealsAnswer } from '@/lib/meal-answer';
import { addMealThankToTodos } from '@/lib/meal-thanks';
import { mealHasRecipe } from '@/lib/meal-recipe';
import { wallMayPlanMeals, wallPlanDayOpen } from '@/lib/meal-plan-wall';
import { validateMealBoard } from '@/lib/meal-validation';
import { getWeekDatesForRange } from '@/lib/meal-constants';
import {
  boardChoiceAt, boardSlotAt, chooseBoardMeal, cookBoardMeal, emptyMealBoard, mealBoardEffort, normalizeMealBoardState,
  recordBoardThanks, setBoardAims, setBoardChoiceTime, setBoardConfirmed, setBoardMark, settleMealBoard, swapBoardPlan,
  toggleBoardTakenOut, unchooseBoardMeal, undoBoardPlanSwap,
} from '@/lib/meal-board';
import { updateTodoData } from '@/lib/todo-data';
import { asObject } from '@/lib/todo-api';

export const dynamic = 'force-dynamic';

const SLOTS: readonly MealSlotType[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const TIME = /^([01]?\d|2[0-3]):[0-5]\d$/;
const MAX_MEAL_ID_LENGTH = 200;

const WALL_ACTIONS = new Set(['choose', 'unchoose', 'cook', 'confirm', 'takenOut', 'setTime']);

function slotOf(value: unknown): MealSlotType | null {
  return typeof value === 'string' && SLOTS.includes(value as MealSlotType) ? value as MealSlotType : null;
}

/**
 * POST /api/meals/board: one change to the meal board.
 *
 * Actions:
 * - `choose` (`date`, `slot`, `mealId`, optional `time`): put a saved meal in
 *   today's chosen block for one meal time. In a Home Screens plan, the meal
 *   is swapped into that slot from elsewhere in this week's plan, and the
 *   meal it replaces takes its place on the week; a meal not planned this
 *   week simply takes the slot.
 * - `unchoose` (`date`, `slot`): take the choice back; the swap is reversed
 *   and the meal returns to its list.
 * - `cook` (`date`, `slot`, `memberId`, optional `mealName` and `mealId`): the
 *   meal was made and `memberId` is thanking the chef; that meal time is marked
 *   cooked for that day, a thank line goes on the shared "Thanks" list, and the
 *   thank-you shows in that meal time for the rest of the day. Other days keep
 *   their planned meals. The clients
 *   pass the meal name and id they showed, so the thank still lands if the
 *   board changed between the tap and the request. A dish still in the recipe
 *   book keeps its recipe id on the thanks item; anything else is plain text.
 * - `confirm` (`date`, `slot`, `mealId`, `confirmed`): tick or untick a meal as
 *   confirmed for that meal time.
 * - `takenOut` (`date`, `slot`, `item`): tick or untick an ingredient as taken
 *   out of the freezer to thaw.
 * - `setTime` (`date`, `slot`, optional `time`): set the serving time a choice
 *   needs when the slot has no usual time.
 * - `mark` (`mealId`, `useFirst`, `useBy`): mark a meal "Use first" with an
 *   optional use-by date, or clear its mark.
 * - `aims` (`easy`, `effort`): how many meals the family hopes to cook from each list.
 *
 * A wall (no editor session) may choose, take back, mark cooked, tick things
 * taken out and set a time, and only while some meal card has "Plan meals on
 * the wall" on and only for the days that allows (`wallPlanDayOpen`), with
 * the grown-up code when the household asked for it. Marks and aims are for
 * a signed-in phone or editor. The rules are `meal-board.ts`; the thank line
 * is `meal-thanks.ts`.
 */
export const POST = withDisplayAuth(async (request: NextRequest) => {
  const parsed = await parseJsonBody<unknown>(request, { maxBytes: SMALL_BODY_BYTES });
  if (parsed instanceof NextResponse) return parsed;
  const body = asObject(parsed);
  if (body instanceof NextResponse) return body;

  const editor = await hasEditorSession(request);
  if (!editor) {
    if (!wallMayPlanMeals(await readConfig())) {
      return NextResponse.json({ error: 'Planning meals from the wall is turned off', code: 'meals.wallPlanOff' }, { status: 403 });
    }
    const locked = await requireGrownUp(request, 'menu-change');
    if (locked) return locked;
  }

  const action = body.action;
  if (typeof action !== 'string' || (!WALL_ACTIONS.has(action) && action !== 'mark' && action !== 'aims')) {
    return NextResponse.json({ error: 'action must be choose, unchoose, cook, confirm, takenOut, setTime, mark or aims' }, { status: 400 });
  }
  if (!editor && !WALL_ACTIONS.has(action)) {
    return NextResponse.json({ error: 'That board change is made from a phone or the editor' }, { status: 403 });
  }

  const stored = await readMealData();
  const { settings, savedMeals } = stored;
  const today = await householdToday();
  const weekStartDay = settings.weekStartDay;
  const weekDates = getWeekDatesForRange(today, weekStartDay);

  const slot = slotOf(body.slot);
  const date = typeof body.date === 'string' ? body.date : '';
  if (action !== 'mark' && action !== 'aims') {
    if (slot === null) return NextResponse.json({ error: 'slot must be one of breakfast, lunch, dinner, snack' }, { status: 400 });
    if (!date || !isValidISODate(date)) {
      return NextResponse.json({ error: 'date must be a date like 2026-09-27' }, { status: 400 });
    }
  }

  const needsMeal = action === 'choose' || action === 'mark';
  const mealId = typeof body.mealId === 'string' ? body.mealId : '';
  if (needsMeal) {
    if (!mealId || mealId.length > MAX_MEAL_ID_LENGTH) {
      return NextResponse.json({ error: 'mealId must name a saved meal' }, { status: 400 });
    }
  }
  const meal = needsMeal ? savedMeals.find((m) => m.id === mealId) : undefined;
  if (needsMeal && (!meal || meal.id.startsWith('mealie:'))) {
    return NextResponse.json({ error: 'That meal is not on the Home Screens meal board', code: 'meals.boardMeal' }, { status: 400 });
  }

  if (action === 'confirm') {
    if (typeof body.mealId !== 'string' || !body.mealId.trim() || body.mealId.length > MAX_MEAL_ID_LENGTH) {
      return NextResponse.json({ error: 'mealId must name the confirmed meal' }, { status: 400 });
    }
    if (body.confirmed !== undefined && typeof body.confirmed !== 'boolean') {
      return NextResponse.json({ error: 'confirmed must be true or false' }, { status: 400 });
    }
  }
  if (action === 'cook' && (typeof body.memberId !== 'string' || !body.memberId.trim() || body.memberId.length > MAX_MEAL_ID_LENGTH)) {
    return NextResponse.json({ error: 'memberId must name who is thanking the chef' }, { status: 400 });
  }
  if (action === 'cook' && body.mealName !== undefined && (typeof body.mealName !== 'string' || body.mealName.trim().length > MAX_MEAL_ID_LENGTH)) {
    return NextResponse.json({ error: 'mealName must name the meal' }, { status: 400 });
  }
  if (action === 'cook' && body.mealId !== undefined && (typeof body.mealId !== 'string' || body.mealId.length > MAX_MEAL_ID_LENGTH)) {
    return NextResponse.json({ error: 'mealId must name the meal' }, { status: 400 });
  }
  if (action === 'choose' || action === 'confirm') {
    if (!settings.enabledSlots.includes(slot!)) {
      return NextResponse.json({ error: 'slot must be a meal the household plans' }, { status: 400 });
    }
    if (date! < today) return NextResponse.json({ error: 'A choice can only be made for today or later' }, { status: 400 });
    if (!editor && !wallPlanDayOpen(date!, today, weekStartDay)) {
      return NextResponse.json({ error: 'The wall plans today to the end of next week', code: 'meals.wallPlanDay' }, { status: 400 });
    }
  }
  if (body.time !== undefined && body.time !== null && (typeof body.time !== 'string' || !TIME.test(body.time))) {
    return NextResponse.json({ error: 'time must be HH:MM' }, { status: 400 });
  }
  if (action === 'choose' && body.effort !== undefined && body.effort !== 'easy' && body.effort !== 'effort') {
    return NextResponse.json({ error: 'effort must be easy or effort' }, { status: 400 });
  }
  if (action === 'takenOut' && (typeof body.item !== 'string' || !body.item.trim() || body.item.length > 200)) {
    return NextResponse.json({ error: 'item must name an ingredient' }, { status: 400 });
  }
  if (action === 'mark') {
    if (body.useFirst !== undefined && typeof body.useFirst !== 'boolean') {
      return NextResponse.json({ error: 'useFirst must be true or false' }, { status: 400 });
    }
    if (body.useBy !== undefined && body.useBy !== '' && body.useBy !== null && (typeof body.useBy !== 'string' || !isValidISODate(body.useBy))) {
      return NextResponse.json({ error: 'useBy must be a date like 2026-09-27' }, { status: 400 });
    }
  }
  if (action === 'aims') {
    for (const key of ['easy', 'effort'] as const) {
      const v = body[key];
      if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v))) {
        return NextResponse.json({ error: 'easy and effort must be numbers' }, { status: 400 });
      }
    }
  }

  // Who is thanking and which dish they are thanking for, captured before the
  // board change. The name travels with the request so the thank still lands
  // after the meal leaves the board; the board key is kept for the cook step.
  let thank: { memberName: string; mealName: string; date: string; locale: string; recipeId?: string } | null = null;
  let cookKey: string | undefined;
  if (action === 'cook') {
    const family = await readFamilyData();
    const member = family.members.find((m) => m.id === body.memberId);
    if (!member) {
      return NextResponse.json({ error: 'That person is not in the family any more. Refresh and try again.', code: 'family.memberRemoved' }, { status: 409 });
    }
    const settled = settleMealBoard(normalizeMealBoardState(stored.board), today, weekStartDay);
    const slotMeal = boardSlotAt(settled, date, slot!, stored.plan, stored.savedMeals, weekStartDay);
    const suppliedName = typeof body.mealName === 'string' ? body.mealName.trim() : '';
    const mealName = slotMeal?.name ?? suppliedName;
    if (!mealName) {
      return NextResponse.json({ error: 'There is no meal on the board at that meal time', code: 'meals.noBoardMeal' }, { status: 400 });
    }
    const suppliedId = typeof body.mealId === 'string' && body.mealId.trim() ? body.mealId.trim() : undefined;
    cookKey = slotMeal?.key ?? suppliedId ?? `text:${mealName}`;
    const recipeMeal = slotMeal?.meal ?? (suppliedId ? stored.savedMeals.find((m) => m.id === suppliedId) : undefined);
    const recipeId = recipeMeal && mealHasRecipe(recipeMeal)
      ? recipeMeal.id
      : cookKey.startsWith('mealie:') ? cookKey : undefined;
    const household = (await readConfig()).settings;
    thank = {
      memberName: member.name,
      mealName,
      date,
      locale: household.formattingLocale || household.locale || 'en-US',
      ...(recipeId ? { recipeId } : {}),
    };
  }

  let changed = false;
  const data = await updateMealData((current) => {
    const start = normalizeMealBoardState(current.board);
    const settled = settleMealBoard(start, today, current.settings.weekStartDay);
    let next: MealBoardState = settled;
    let nextPlan = current.plan;

    switch (action) {
      case 'choose': {
        const chosenMeal = current.savedMeals.find((m) => m.id === mealId);
        if (!chosenMeal) return current;
        const effort: MealBoardEffort = body.effort === 'easy' || body.effort === 'effort'
          ? body.effort as MealBoardEffort
          : mealBoardEffort(chosenMeal);
        const swapped = current.settings.planSource !== 'mealie'
          ? swapBoardPlan(current.plan, date as string, slot!, chosenMeal.id, weekDates)
          : { plan: current.plan, from: undefined };
        nextPlan = swapped.plan;
        next = chooseBoardMeal(settled, {
          date: date as string, slot: slot!, mealId: chosenMeal.id, effort,
          ...(swapped.from ? { from: swapped.from } : {}),
          ...(typeof body.time === 'string' ? { time: body.time } : {}),
        });
        break;
      }
      case 'unchoose': {
        const choice = boardChoiceAt(settled, date as string, slot!);
        if (choice && current.settings.planSource !== 'mealie') {
          nextPlan = undoBoardPlanSwap(current.plan, choice);
        }
        next = unchooseBoardMeal(settled, date as string, slot!);
        break;
      }
      case 'cook': {
        next = cookBoardMeal(settled, date as string, slot!, cookKey);
        if (thank) {
          next = recordBoardThanks(next, {
            date: date as string, slot: slot!, memberName: thank.memberName, mealName: thank.mealName,
          });
        }
        break;
      }
      case 'confirm':
        next = setBoardConfirmed(
          settled, date as string, slot!, body.mealId as string, body.confirmed !== false,
        );
        break;
      case 'takenOut': {
        let base = settled;
        if (!boardChoiceAt(base, date as string, slot!)) {
          const planned = current.plan.find((p) => p.date === date && p.slot === slot);
          const meal = planned?.mealId ? current.savedMeals.find((m) => m.id === planned.mealId) : undefined;
          if (meal && !meal.id.startsWith('mealie:')) {
            base = chooseBoardMeal(base, { date: date as string, slot: slot!, mealId: meal.id, effort: mealBoardEffort(meal) });
          }
        }
        next = toggleBoardTakenOut(base, date as string, slot!, body.item as string);
        break;
      }
      case 'setTime': {
        let base = settled;
        if (!boardChoiceAt(base, date as string, slot!)) {
          const planned = current.plan.find((p) => p.date === date && p.slot === slot);
          const meal = planned?.mealId ? current.savedMeals.find((m) => m.id === planned.mealId) : undefined;
          if (meal && !meal.id.startsWith('mealie:')) {
            base = chooseBoardMeal(base, { date: date as string, slot: slot!, mealId: meal.id, effort: mealBoardEffort(meal) });
          }
        }
        next = setBoardChoiceTime(base, date as string, slot!, typeof body.time === 'string' ? body.time : undefined);
        break;
      }
      case 'mark':
        next = setBoardMark(settled, mealId as string, {
          useFirst: body.useFirst === true,
          ...(typeof body.useBy === 'string' && body.useBy ? { useBy: body.useBy } : {}),
        });
        break;
      case 'aims':
        next = setBoardAims(settled, {
          ...(typeof body.easy === 'number' ? { easy: body.easy } : {}),
          ...(typeof body.effort === 'number' ? { effort: body.effort } : {}),
        });
        break;
    }

    if (next === start && nextPlan === current.plan) return current;
    changed = true;
    const invalid = validateMealBoard(next);
    if (invalid) throw NextResponse.json({ error: invalid }, { status: 400 });
    return { ...current, board: next, ...(nextPlan !== current.plan ? { plan: nextPlan } : {}) };
  });

  // A change that only settled an old choice still writes the settled board;
  // report it as a change so a surface redraws.
  if (!changed && (data.board ?? emptyMealBoard()) !== stored.board) changed = true;

  // The thank is written even if the board already let the meal go: the name
  // and recipe book link were captured when the thank was sent.
  if (thank) {
    await updateTodoData((current) => addMealThankToTodos(current, thank!).data);
  }

  return NextResponse.json({ ...(await mealsAnswer(data)), changed });
}, 'Failed to change the meal board');
