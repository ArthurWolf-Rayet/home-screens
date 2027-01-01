import { describe, expect, it } from 'vitest';
import type { MealBoardState, MealSettings, SavedMeal } from '@/types/config';
import {
  boardChoiceAt, boardMarkFor, boardSlotAt, boardThanksAt, boardThawItems, cameHomeFactsFromState, chooseBoardMeal, cookBoardMeal,
  emptyMealBoard, isCameHomeStateKey, mealBoardEffort, mealBoardPlanLists, normalizeMealBoardState, parseCameHomeFacts,
  recordBoardThanks, setBoardAims, setBoardChoiceTime, setBoardConfirmed, setBoardMark, settleMealBoard, suggestBoardList, swapBoardPlan,
  toggleBoardTakenOut, undoBoardPlanSwap, whatsInIt, type CameHomeFacts,
} from '../meal-board';

function meal(id: string, name: string, extra: Partial<SavedMeal> = {}): SavedMeal {
  return { id, name, emoji: '🍝', tags: [], ingredients: [], ...extra } as SavedMeal;
}

const settings = (times: MealSettings['defaultSlotTimes'] = {}): Pick<MealSettings, 'defaultSlotTimes'> => ({ defaultSlotTimes: times });

// 2026-12-21 is a Monday.
const TODAY = '2026-12-21';

describe('mealBoardEffort', () => {
  it('puts medium and hard difficulty in Effort, everything else in Easy', () => {
    expect(mealBoardEffort({ difficulty: 'medium' } as SavedMeal)).toBe('effort');
    expect(mealBoardEffort({ difficulty: 'hard' } as SavedMeal)).toBe('effort');
    expect(mealBoardEffort({ difficulty: 'easy' } as SavedMeal)).toBe('easy');
    expect(mealBoardEffort({} as SavedMeal)).toBe('easy');
  });
});

describe('the plan\'s meals left on the board', () => {
  const meals = [
    meal('easy1', 'Pasta', { difficulty: 'easy' }),
    meal('hard1', 'Roast', { difficulty: 'hard' }),
  ];
  const plan = [
    { date: TODAY, slot: 'lunch' as const, mealId: 'easy1' },
    { date: TODAY, slot: 'dinner' as const, mealId: 'hard1' },
    { date: '2026-12-22', slot: 'lunch' as const, mealId: 'easy1' },
    { date: '2026-12-22', slot: 'dinner' as const, mealId: 'hard1' },
    { date: '2026-12-23', slot: 'dinner' as const, customText: 'Takeaway' },
  ];
  const slots = ['lunch', 'dinner'] as const;

  it('leaves out days gone by and dishes cooked this week, even when planned again', () => {
    const planLater = [
      { date: '2026-12-21', slot: 'dinner' as const, mealId: 'hard1' },
      { date: '2026-12-22', slot: 'dinner' as const, mealId: 'hard1' },
      { date: '2026-12-24', slot: 'lunch' as const, mealId: 'easy1' },
      { date: '2026-12-25', slot: 'dinner' as const, mealId: 'hard1' },
    ];
    const board = cookBoardMeal(emptyMealBoard(), '2026-12-22', 'dinner', 'hard1');
    const lists = mealBoardPlanLists(board, planLater, meals, slots, '2026-12-23', 'monday');
    expect(lists.easy.map((r) => `${r.date}|${r.slot}|${r.name}`)).toEqual(['2026-12-24|lunch|Pasta']);
    expect(lists.effort).toEqual([]);
  });

  it('splits the week by difficulty and leaves today for the chosen block', () => {
    const lists = mealBoardPlanLists(emptyMealBoard(), plan, meals, slots, TODAY, 'monday');
    expect(lists.easy.map((r) => `${r.date}|${r.slot}|${r.name}`)).toEqual([
      '2026-12-22|lunch|Pasta',
      '2026-12-23|dinner|Takeaway',
    ]);
    expect(lists.effort.map((r) => `${r.date}|${r.slot}|${r.name}`)).toEqual([
      '2026-12-22|dinner|Roast',
    ]);
  });

  it('fills today from the plan and lets a board choice replace it', () => {
    const board = emptyMealBoard();
    const dinner = boardSlotAt(board, TODAY, 'dinner', plan, meals, 'monday');
    expect(dinner?.name).toBe('Roast');
    expect(dinner?.fromPlan).toBe(true);
    const changed = chooseBoardMeal(board, { date: TODAY, slot: 'dinner', mealId: 'easy1', effort: 'easy' });
    const swapped = boardSlotAt(changed, TODAY, 'dinner', plan, meals, 'monday');
    expect(swapped?.name).toBe('Pasta');
    expect(swapped?.fromPlan).toBe(false);
  });

  it('remembers confirmation for one meal and clears it when a meal is cooked', () => {
    const board = emptyMealBoard();
    const dinner = boardSlotAt(board, TODAY, 'dinner', plan, meals, 'monday')!;
    const confirmed = setBoardConfirmed(board, TODAY, 'dinner', dinner.key, true);
    expect(boardSlotAt(confirmed, TODAY, 'dinner', plan, meals, 'monday')?.confirmed).toBe(true);
    expect(setBoardConfirmed(confirmed, TODAY, 'dinner', dinner.key, true)).toBe(confirmed);
    const off = setBoardConfirmed(confirmed, TODAY, 'dinner', dinner.key, false);
    expect(boardSlotAt(off, TODAY, 'dinner', plan, meals, 'monday')?.confirmed).toBe(false);
    const cooked = cookBoardMeal(confirmed, TODAY, 'dinner', 'hard1');
    expect(boardSlotAt(cooked, TODAY, 'dinner', plan, meals, 'monday')).toBeNull();
    expect(boardSlotAt(cooked, '2026-12-22', 'dinner', plan, meals, 'monday')?.name).toBe('Roast');
    expect(cooked.confirmed).toEqual([]);
  });

  it('keeps valid confirmations and drops bad ones', () => {
    const state = normalizeMealBoardState({
      confirmed: [
        { date: TODAY, slot: 'dinner', mealId: 'hard1' },
        { date: TODAY, slot: 'dinner', mealId: 'dupe' },
        { date: 'nope', slot: 'dinner', mealId: 'x' },
      ],
    });
    expect(state.confirmed).toEqual([{ date: TODAY, slot: 'dinner', mealId: 'hard1' }]);
  });
});

describe('normalizeMealBoardState', () => {
  it('returns defaults for junk', () => {
    expect(normalizeMealBoardState(null)).toEqual(emptyMealBoard());
    expect(normalizeMealBoardState({ aims: { easy: 99, effort: -3 } }).aims).toEqual({ easy: 28, effort: 0 });
  });

  it('keeps valid entries and drops bad ones', () => {
    const state = normalizeMealBoardState({
      chosen: [
        { date: TODAY, slot: 'dinner', mealId: 'a', time: '18:30', takenOut: ['chicken', 'chicken'] },
        { date: 'not-a-date', slot: 'dinner', mealId: 'b' },
        { date: TODAY, slot: 'teatime', mealId: 'c' },
        { date: TODAY, slot: 'dinner', mealId: 'dupe' },
      ],
      cooked: [
        { date: TODAY, slot: 'dinner', mealId: 'x', extra: 1 },
        { date: TODAY, slot: 'dinner', mealId: 'dupe' },
        { date: TODAY, slot: 'teatime', mealId: 'bad-slot' },
        { mealId: 'old-week-form', week: TODAY },
      ],
      marks: { a: { useFirst: true, useBy: '2026-12-24' }, b: {}, c: { useBy: 'garbage' } },
      aims: { easy: 5.4 },
      lastPicked: 'effort',
    });
    expect(state.chosen).toEqual([{ date: TODAY, slot: 'dinner', mealId: 'a', time: '18:30', takenOut: ['chicken'] }]);
    expect(state.cooked).toEqual([{ date: TODAY, slot: 'dinner', mealId: 'x' }]);
    expect(state.marks).toEqual({ a: { useFirst: true, useBy: '2026-12-24' } });
    expect(state.aims).toEqual({ easy: 5, effort: 3 });
    expect(state.lastPicked).toBe('effort');
  });
});

describe('settleMealBoard', () => {
  it('drops past choices, cooked meals and thank-yous from earlier days', () => {
    const board: MealBoardState = {
      ...emptyMealBoard(),
      chosen: [
        { date: '2026-12-20', slot: 'dinner', mealId: 'a' },
        { date: TODAY, slot: 'dinner', mealId: 'b' },
      ],
      cooked: [
        { date: '2026-12-20', slot: 'dinner', mealId: 'x' },
        { date: TODAY, slot: 'dinner', mealId: 'y' },
      ],
      thanks: [
        { date: '2026-12-20', slot: 'dinner', memberName: 'Ava', mealName: 'Old' },
        { date: TODAY, slot: 'dinner', memberName: 'Ava', mealName: 'New' },
      ],
    };
    const next = settleMealBoard(board, TODAY, 'monday');
    expect(next.chosen.map((c) => c.mealId)).toEqual(['b']);
    expect(next.cooked.map((c) => c.mealId)).toEqual(['y']);
    expect(next.thanks.map((t) => t.mealName)).toEqual(['New']);
  });

  it('keeps a meal cooked earlier this week and drops last week\'s cooked meals', () => {
    const board: MealBoardState = {
      ...emptyMealBoard(),
      cooked: [
        { date: '2026-12-20', slot: 'dinner', mealId: 'lastweek' },
        { date: '2026-12-22', slot: 'dinner', mealId: 'thisweek' },
      ],
    };
    const next = settleMealBoard(board, '2026-12-23', 'monday');
    expect(next.cooked.map((c) => c.mealId)).toEqual(['thisweek']);
  });

  it('returns the same state when nothing is stale', () => {
    const board = emptyMealBoard();
    expect(settleMealBoard(board, TODAY, 'monday')).toBe(board);
  });
});

describe('lists, choosing, cooking', () => {
  const meals = [
    meal('easy1', 'Pasta', { effort: 'easy' }),
    meal('easy2', 'Soup', { difficulty: 'easy' }),
    meal('hard1', 'Roast', { difficulty: 'hard' }),
    meal('mealie:r1', 'Online'),
  ];

  it('splits the plan by effort and carries each dish\'s marks', () => {
    const plan = [
      { date: '2026-12-22', slot: 'lunch' as const, mealId: 'easy1' },
      { date: '2026-12-22', slot: 'dinner' as const, mealId: 'hard1' },
      { date: '2026-12-23', slot: 'lunch' as const, mealId: 'easy2' },
      { date: '2026-12-29', slot: 'dinner' as const, mealId: 'hard1' },
    ];
    const board = setBoardMark(emptyMealBoard(), 'easy2', { useFirst: true });
    const lists = mealBoardPlanLists(board, plan, meals, ['lunch', 'dinner'], TODAY, 'monday');
    expect(lists.easy.map((r) => `${r.date}|${r.meal?.id}`)).toEqual(['2026-12-22|easy1', '2026-12-23|easy2']);
    expect(lists.easy[1].useFirst).toBe(true);
    expect(lists.effort.map((r) => `${r.date}|${r.slot}`)).toEqual(['2026-12-22|dinner', '2026-12-29|dinner']);
  });

  it('offers today\'s other meal times when changing one, over every planned week', () => {
    const plan = [
      { date: TODAY, slot: 'lunch' as const, mealId: 'easy1' },
      { date: TODAY, slot: 'dinner' as const, mealId: 'hard1' },
      { date: '2026-12-22', slot: 'dinner' as const, mealId: 'easy2' },
      { date: '2026-12-29', slot: 'dinner' as const, mealId: 'hard1' },
    ];
    const board = emptyMealBoard();
    // The board's own lists leave today to the chosen block.
    const boardLists = mealBoardPlanLists(board, plan, meals, ['lunch', 'dinner'], TODAY, 'monday');
    expect(boardLists.easy.map((r) => `${r.date}|${r.slot}`)).toEqual(['2026-12-22|dinner']);
    expect(boardLists.effort.map((r) => `${r.date}|${r.slot}`)).toEqual(['2026-12-29|dinner']);
    // Changing today's dinner offers today's lunch and leaves dinner out.
    const changingDinner = mealBoardPlanLists(board, plan, meals, ['lunch', 'dinner'], TODAY, 'monday', undefined, {
      includeToday: true, skipTodaySlot: 'dinner',
    });
    expect(changingDinner.easy.map((r) => `${r.date}|${r.slot}|${r.name}`)).toEqual([
      '2026-12-21|lunch|Pasta',
      '2026-12-22|dinner|Soup',
    ]);
    expect(changingDinner.effort.map((r) => `${r.date}|${r.slot}`)).toEqual(['2026-12-29|dinner']);
  });

  it('replaces the slot and keeps a meal in one slot only', () => {
    let board = chooseBoardMeal(emptyMealBoard(), { date: TODAY, slot: 'lunch', mealId: 'easy1', effort: 'easy' });
    board = chooseBoardMeal(board, { date: TODAY, slot: 'dinner', mealId: 'easy1', effort: 'easy' });
    expect(board.chosen).toHaveLength(1);
    expect(board.chosen[0].slot).toBe('dinner');
    board = chooseBoardMeal(board, { date: TODAY, slot: 'dinner', mealId: 'hard1', effort: 'effort' });
    expect(board.chosen.map((c) => c.mealId)).toEqual(['hard1']);
  });

  it('keeps ticks on a repeated choice and sets served time', () => {
    let board = chooseBoardMeal(emptyMealBoard(), { date: TODAY, slot: 'dinner', mealId: 'hard1', effort: 'effort' });
    board = toggleBoardTakenOut(board, TODAY, 'dinner', 'chicken');
    board = chooseBoardMeal(board, { date: TODAY, slot: 'dinner', mealId: 'hard1', effort: 'effort' });
    expect(board.chosen[0].takenOut).toEqual(['chicken']);
    board = setBoardChoiceTime(board, TODAY, 'dinner', '19:00');
    expect(board.chosen[0].time).toBe('19:00');
    board = setBoardChoiceTime(board, TODAY, 'dinner', undefined);
    expect(board.chosen[0].time).toBeUndefined();
  });

  it('cooking clears its mark and takes the dish off the lists for the rest of the week', () => {
    const plan = [
      { date: TODAY, slot: 'dinner' as const, mealId: 'hard1' },
      { date: '2026-12-22', slot: 'dinner' as const, mealId: 'hard1' },
      { date: '2026-12-29', slot: 'dinner' as const, mealId: 'hard1' },
    ];
    let board = setBoardMark(emptyMealBoard(), 'hard1', { useFirst: true, useBy: '2026-12-22' });
    board = chooseBoardMeal(board, { date: TODAY, slot: 'dinner', mealId: 'hard1', effort: 'effort' });
    board = cookBoardMeal(board, TODAY, 'dinner');
    expect(board.chosen).toHaveLength(0);
    expect(board.marks.hard1).toBeUndefined();
    expect(board.cooked).toEqual([{ date: TODAY, slot: 'dinner', mealId: 'hard1' }]);
    // The rest of this week keeps it off the lists; next week it is back.
    expect(mealBoardPlanLists(board, plan, meals, ['dinner'], TODAY, 'monday').effort.map((r) => r.date))
      .toEqual(['2026-12-29']);
    const nextDay = '2026-12-22';
    expect(mealBoardPlanLists(settleMealBoard(board, nextDay, 'monday'), plan, meals, ['dinner'], nextDay, 'monday')
      .effort.map((r) => r.date)).toEqual(['2026-12-29']);
    expect(mealBoardPlanLists(board, plan, meals, ['dinner'], TODAY, 'monday', undefined, { includeToday: true })
      .effort.map((r) => r.date)).toEqual(['2026-12-29']);
    const nextWeek = '2026-12-28';
    expect(mealBoardPlanLists(settleMealBoard(board, nextWeek, 'monday'), plan, meals, ['dinner'], nextWeek, 'monday')
      .effort.map((r) => r.date)).toEqual(['2026-12-29']);
  });

  it('choosing a meal again clears a cooked mark and thank-you for that meal time', () => {
    let board = chooseBoardMeal(emptyMealBoard(), { date: TODAY, slot: 'dinner', mealId: 'hard1', effort: 'effort' });
    board = cookBoardMeal(board, TODAY, 'dinner');
    board = recordBoardThanks(board, { date: TODAY, slot: 'dinner', memberName: 'Ava', mealName: 'Roast' });
    board = chooseBoardMeal(board, { date: TODAY, slot: 'dinner', mealId: 'hard1', effort: 'effort' });
    expect(board.cooked).toEqual([]);
    expect(board.thanks).toEqual([]);
    expect(boardSlotAt(board, TODAY, 'dinner', [], meals, 'monday')?.name).toBe('Roast');
  });

  it('cooks a typed plan meal by its text key so that meal time goes blank', () => {
    const plan = [
      { date: TODAY, slot: 'dinner' as const, customText: 'Takeaway' },
      { date: '2026-12-22', slot: 'dinner' as const, customText: 'Leftovers' },
    ];
    const board = emptyMealBoard();
    const slot = boardSlotAt(board, TODAY, 'dinner', plan, [], 'monday');
    expect(slot?.key).toBe('text:Takeaway');
    const cooked = cookBoardMeal(board, TODAY, 'dinner', slot?.key);
    expect(boardSlotAt(cooked, TODAY, 'dinner', plan, [], 'monday')).toBeNull();
    const tomorrow = boardSlotAt(cooked, '2026-12-22', 'dinner', plan, [], 'monday');
    expect(tomorrow?.name).toBe('Leftovers');
    expect(mealBoardPlanLists(cooked, plan, [], ['dinner'], TODAY, 'monday').easy
      .map((r) => r.name)).toEqual(['Leftovers']);
    const afterTomorrow = cookBoardMeal(cooked, '2026-12-22', 'dinner', tomorrow?.key);
    expect(mealBoardPlanLists(afterTomorrow, plan, [], ['dinner'], TODAY, 'monday').easy).toEqual([]);
  });

  it('setBoardAims clamps and returns the same state when unchanged', () => {
    const board = emptyMealBoard();
    expect(setBoardAims(board, { easy: 4 })).toBe(board);
    expect(setBoardAims(board, { easy: 6.7, effort: 100 }).aims).toEqual({ easy: 7, effort: 28 });
  });
});

describe('swapping today\'s plan from the board', () => {
  const plan = [
    { date: TODAY, slot: 'lunch' as const, mealId: 'lasagna' },
    { date: '2026-12-24', slot: 'lunch' as const, mealId: 'pasta' },
    { date: '2026-12-22', slot: 'dinner' as const, mealId: 'curry' },
  ];

  it('swaps the chosen meal from another day into today and puts today\'s meal in its place', () => {
    const swapped = swapBoardPlan(plan, TODAY, 'lunch', 'pasta');
    expect(swapped.from).toEqual({ date: '2026-12-24', slot: 'lunch' });
    expect(swapped.plan.find((p) => p.date === TODAY && p.slot === 'lunch')?.mealId).toBe('pasta');
    expect(swapped.plan.find((p) => p.date === '2026-12-24' && p.slot === 'lunch')?.mealId).toBe('lasagna');
  });

  it('swaps with today\'s other meal time first, and finds a meal planned on a later week', () => {
    const twoWeeks = [
      { date: TODAY, slot: 'lunch' as const, mealId: 'lasagna' },
      { date: TODAY, slot: 'dinner' as const, mealId: 'curry' },
      { date: '2026-12-30', slot: 'dinner' as const, mealId: 'pasta' },
    ];
    const sameDay = swapBoardPlan(twoWeeks, TODAY, 'lunch', 'curry');
    expect(sameDay.from).toEqual({ date: TODAY, slot: 'dinner' });
    expect(sameDay.plan.find((p) => p.date === TODAY && p.slot === 'lunch')?.mealId).toBe('curry');
    expect(sameDay.plan.find((p) => p.date === TODAY && p.slot === 'dinner')?.mealId).toBe('lasagna');
    const laterWeek = swapBoardPlan(twoWeeks, TODAY, 'lunch', 'pasta');
    expect(laterWeek.from).toEqual({ date: '2026-12-30', slot: 'dinner' });
    expect(laterWeek.plan.find((p) => p.date === '2026-12-30' && p.slot === 'dinner')?.mealId).toBe('lasagna');
  });

  it('puts a meal not planned in today\'s slot, leaving the rest of the plan alone', () => {
    const swapped = swapBoardPlan(plan, TODAY, 'lunch', 'new-meal');
    expect(swapped.from).toBeUndefined();
    expect(swapped.plan.find((p) => p.date === TODAY && p.slot === 'lunch')?.mealId).toBe('new-meal');
    expect(swapped.plan.find((p) => p.date === '2026-12-24' && p.slot === 'lunch')?.mealId).toBe('pasta');
  });

  it('returns the same plan when the chosen meal is already planned there', () => {
    expect(swapBoardPlan(plan, TODAY, 'lunch', 'lasagna').plan).toBe(plan);
  });

  it('takes the swap back with the choice', () => {
    const swapped = swapBoardPlan(plan, TODAY, 'lunch', 'pasta');
    const board = chooseBoardMeal(emptyMealBoard(), {
      date: TODAY, slot: 'lunch', mealId: 'pasta', effort: 'easy', from: swapped.from,
    });
    const choice = boardChoiceAt(board, TODAY, 'lunch')!;
    expect(choice.from).toEqual({ date: '2026-12-24', slot: 'lunch' });
    const back = undoBoardPlanSwap(swapped.plan, choice);
    expect(back.find((p) => p.date === TODAY && p.slot === 'lunch')?.mealId).toBe('lasagna');
    expect(back.find((p) => p.date === '2026-12-24' && p.slot === 'lunch')?.mealId).toBe('pasta');
  });
});

describe('thanks on the board', () => {
  it('shows a thank-you for that day only; a new day drops it', () => {
    const board = recordBoardThanks(emptyMealBoard(), {
      date: TODAY, slot: 'lunch', memberName: 'Gaius', mealName: 'Pasta',
    });
    expect(boardThanksAt(board, TODAY, 'lunch')).toEqual({
      date: TODAY, slot: 'lunch', memberName: 'Gaius', mealName: 'Pasta',
    });
    expect(boardThanksAt(board, TODAY, 'dinner')).toBeUndefined();
    const nextDay = settleMealBoard(board, '2026-12-22', 'monday');
    expect(boardThanksAt(nextDay, '2026-12-22', 'lunch')).toBeUndefined();
    expect(nextDay.thanks).toEqual([]);
  });

  it('replaces the thank-you when another thank is sent for the same meal time', () => {
    let board = recordBoardThanks(emptyMealBoard(), {
      date: TODAY, slot: 'lunch', memberName: 'Gaius', mealName: 'Pasta',
    });
    board = recordBoardThanks(board, {
      date: TODAY, slot: 'lunch', memberName: 'Holly', mealName: 'Pasta',
    });
    expect(board.thanks).toHaveLength(1);
    expect(boardThanksAt(board, TODAY, 'lunch')?.memberName).toBe('Holly');
  });
});

describe('suggestBoardList', () => {
  const row = (id: string, useFirst = false, useBy: string | null = null) => ({
    meal: meal(id, id), effort: 'easy' as const, useFirst, useBy,
  });

  it('is null with no meals and the only list with one list', () => {
    const empty = { easy: [], effort: [] };
    expect(suggestBoardList(empty, { easy: 4, effort: 3 }, undefined)).toBeNull();
    expect(suggestBoardList({ easy: [row('a')], effort: [] }, { easy: 4, effort: 3 }, undefined)).toEqual({ effort: 'easy', reason: 'turn' });
  });

  it('suggests the list with the more urgent use-first meal', () => {
    const lists = {
      easy: [row('a', true, '2026-12-25')],
      effort: [row('b', true, '2026-12-22')],
    };
    expect(suggestBoardList(lists, { easy: 4, effort: 3 }, 'effort')).toEqual({ effort: 'effort', reason: 'use-first' });
  });

  it('suggests by aim share, without counting an aim of 0', () => {
    const lists = {
      easy: [row('a'), row('b')],
      effort: [row('c')],
    };
    expect(suggestBoardList(lists, { easy: 4, effort: 3 }, 'easy')).toEqual({ effort: 'easy', reason: 'aim' });
    expect(suggestBoardList(lists, { easy: 8, effort: 3 }, 'easy')).toEqual({ effort: 'effort', reason: 'aim' });
    expect(suggestBoardList(lists, { easy: 0, effort: 0 }, 'easy')?.reason).toBe('turn');
  });
});

describe('what came home', () => {
  it('recognises the plugin state key and parses items', () => {
    expect(isCameHomeStateKey('plugin:shop:meal-came-home')).toBe(true);
    expect(isCameHomeStateKey('plugin:shop:other')).toBe(false);
    const facts = parseCameHomeFacts(JSON.stringify({
      items: [{ name: ' Chicken ', frozen: true }, { name: 'Milk', inFreezer: false, useBy: '2026-12-22' }, { name: '' }, 'junk'],
    }));
    expect(facts.items).toEqual([{ name: 'Chicken', frozen: true }, { name: 'Milk', useBy: '2026-12-22' }]);
    expect(parseCameHomeFacts('not json')).toEqual({ items: [] });
  });

  it('merges facts from every plugin state key', () => {
    const facts = cameHomeFactsFromState(new Map([
      ['plugin:a:meal-came-home', { value: '{"items":[{"name":"Chicken","frozen":true}]}' }],
      ['plugin:b:meal-came-home', { value: '{"items":[{"name":"chicken","useBy":"2026-12-24"}]}' }],
      ['plugin:c:other', { value: '{"items":[{"name":"Rice","useBy":"2026-12-22"}]}' }],
    ]));
    expect(facts.items).toEqual([{ name: 'chicken', frozen: true, useBy: '2026-12-24' }]);
  });

  it('marks a meal use-first from a came-home use-by date, and the family mark wins only when earlier', () => {
    const facts: CameHomeFacts = { items: [{ name: 'Chicken', useBy: '2026-12-24' }] };
    const dish = meal('m', 'Curry', { ingredients: [{ name: 'Chicken', amount: '1' }] });
    expect(boardMarkFor(dish, emptyMealBoard(), facts)).toEqual({ useFirst: true, useBy: '2026-12-24', useBySource: 'cameHome' });
    const own = setBoardMark(emptyMealBoard(), 'm', { useBy: '2026-12-23' });
    expect(boardMarkFor(dish, own, facts)).toEqual({ useFirst: true, useBy: '2026-12-23', useBySource: 'mark' });
  });

  it('works out when frozen things come out, and ticks them', () => {
    const facts: CameHomeFacts = { items: [{ name: 'Chicken', frozen: true }, { name: 'Peas', frozen: true }] };
    const dish = meal('m', 'Curry', {
      ingredients: [{ name: 'Chicken', amount: '1' }, { name: 'Peas', amount: '1', thawHours: 2 }],
    });
    const s = settings({ dinner: '18:00' });
    const items = boardThawItems({ meal: dish, choice: { date: TODAY, slot: 'dinner', mealId: 'm' }, slot: 'dinner', settings: s, facts, todayISO: TODAY, nowMinutes: 600 });
    expect(items.map((i) => [i.key, i.outAt, i.dayBefore, i.late])).toEqual([
      ['chicken', '06:00', false, true],
      ['peas', '16:00', false, false],
    ]);
    const board = toggleBoardTakenOut(chooseBoardMeal(emptyMealBoard(), { date: TODAY, slot: 'dinner', mealId: 'm', effort: 'easy' }), TODAY, 'dinner', 'chicken');
    const ticked = boardThawItems({ meal: dish, choice: board.chosen[0], slot: 'dinner', settings: s, facts, todayISO: TODAY, nowMinutes: 600 });
    expect(ticked[0].takenOut).toBe(true);
  });

  it('flags a passed time as late but still lists it, and lists no time when none is set', () => {
    const facts: CameHomeFacts = { items: [{ name: 'Chicken', frozen: true }] };
    const dish = meal('m', 'Curry', { ingredients: [{ name: 'Chicken', amount: '1' }] });
    const late = boardThawItems({ meal: dish, choice: { date: TODAY, slot: 'dinner', mealId: 'm' }, slot: 'dinner', settings: settings({ dinner: '18:00' }), facts, todayISO: TODAY, nowMinutes: 800 });
    expect(late[0].late).toBe(true);
    expect(late[0].outAt).toBe('06:00');
    const noTime = boardThawItems({ meal: dish, choice: { date: TODAY, slot: 'dinner', mealId: 'm' }, slot: 'dinner', settings: settings(), facts, todayISO: TODAY, nowMinutes: 800 });
    expect(noTime[0].servingTime).toBeNull();
    expect(noTime[0].outAt).toBeNull();
    expect(noTime[0].late).toBe(false);
  });
});

describe('whatsInIt', () => {
  it('prefers the description, then the first notes line, then three ingredients', () => {
    expect(whatsInIt(meal('a', 'A', { description: ' Tasty ', notes: 'note' }))).toBe('Tasty');
    expect(whatsInIt(meal('a', 'A', { notes: '\n first line \nsecond' }))).toBe('first line');
    expect(whatsInIt(meal('a', 'A', { ingredients: [{ name: 'One' }, { name: 'Two' }, { name: 'Three' }, { name: 'Four' }] }))).toBe('One, Two, Three');
    expect(whatsInIt(meal('a', 'A'))).toBeNull();
  });
});
