import { describe, expect, it } from 'vitest';
import type { MealBoardState, MealSettings, SavedMeal } from '@/types/config';
import {
  boardMarkFor, boardSlotAt, boardThawItems, cameHomeFactsFromState, chooseBoardMeal, cookBoardMeal, emptyMealBoard, isCameHomeStateKey,
  mealBoardEffort, mealBoardLists, mealBoardPlanLists, normalizeMealBoardState, parseCameHomeFacts, setBoardAims, setBoardChoiceTime,
  setBoardConfirmed, setBoardMark, settleMealBoard, suggestBoardList, toggleBoardTakenOut, unchooseBoardMeal, whatsInIt, type CameHomeFacts,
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

describe('this week\'s plan on the board', () => {
  const week = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'];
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

  it('splits the week by difficulty and leaves today for the chosen block', () => {
    const lists = mealBoardPlanLists(emptyMealBoard(), plan, meals, week, slots, TODAY, 'monday');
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
    const cooked = cookBoardMeal(confirmed, TODAY, 'dinner', 'monday', 'hard1');
    expect(boardSlotAt(cooked, TODAY, 'dinner', plan, meals, 'monday')).toBeNull();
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
      cooked: [{ mealId: 'x', week: TODAY, extra: 1 }, { mealId: 'x', week: TODAY }, { mealId: 'y', week: 'nope' }],
      marks: { a: { useFirst: true, useBy: '2026-12-24' }, b: {}, c: { useBy: 'garbage' } },
      aims: { easy: 5.4 },
      lastPicked: 'effort',
    });
    expect(state.chosen).toEqual([{ date: TODAY, slot: 'dinner', mealId: 'a', time: '18:30', takenOut: ['chicken'] }]);
    expect(state.cooked).toEqual([{ mealId: 'x', week: TODAY }]);
    expect(state.marks).toEqual({ a: { useFirst: true, useBy: '2026-12-24' } });
    expect(state.aims).toEqual({ easy: 5, effort: 3 });
    expect(state.lastPicked).toBe('effort');
  });
});

describe('settleMealBoard', () => {
  it('drops past choices and cooked meals from past weeks', () => {
    const board: MealBoardState = {
      ...emptyMealBoard(),
      chosen: [
        { date: '2026-12-20', slot: 'dinner', mealId: 'a' },
        { date: TODAY, slot: 'dinner', mealId: 'b' },
      ],
      cooked: [{ mealId: 'x', week: '2026-12-14' }, { mealId: 'y', week: TODAY }],
    };
    const next = settleMealBoard(board, TODAY, 'monday');
    expect(next.chosen.map((c) => c.mealId)).toEqual(['b']);
    expect(next.cooked.map((c) => c.mealId)).toEqual(['y']);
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

  it('splits by effort, leaves Mealie out, and leads with use-first meals', () => {
    let board = emptyMealBoard();
    board = setBoardMark(board, 'easy2', { useFirst: true });
    const lists = mealBoardLists(board, meals, TODAY, 'monday');
    expect(lists.easy.map((r) => r.meal.id)).toEqual(['easy2', 'easy1']);
    expect(lists.effort.map((r) => r.meal.id)).toEqual(['hard1']);
  });

  it('lifts a chosen meal from its list and returns it when unchosen', () => {
    let board = chooseBoardMeal(emptyMealBoard(), { date: TODAY, slot: 'dinner', mealId: 'easy1', effort: 'easy' });
    expect(mealBoardLists(board, meals, TODAY, 'monday').easy.map((r) => r.meal.id)).toEqual(['easy2']);
    expect(board.lastPicked).toBe('easy');
    board = unchooseBoardMeal(board, TODAY, 'dinner');
    expect(mealBoardLists(board, meals, TODAY, 'monday').easy.map((r) => r.meal.id)).toContain('easy1');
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

  it('cooking leaves the meal off the board for the week and clears its mark', () => {
    let board = setBoardMark(emptyMealBoard(), 'hard1', { useFirst: true, useBy: '2026-12-22' });
    board = chooseBoardMeal(board, { date: TODAY, slot: 'dinner', mealId: 'hard1', effort: 'effort' });
    board = cookBoardMeal(board, TODAY, 'dinner', 'monday');
    expect(board.chosen).toHaveLength(0);
    expect(board.marks.hard1).toBeUndefined();
    expect(mealBoardLists(board, meals, TODAY, 'monday').effort).toHaveLength(0);
    // Next week it is back.
    const nextWeek = '2026-12-28';
    expect(mealBoardLists(settleMealBoard(board, nextWeek, 'monday'), meals, nextWeek, 'monday').effort).toHaveLength(1);
  });

  it('cooks a typed plan meal by its text key so it leaves the board too', () => {
    const plan = [
      { date: TODAY, slot: 'dinner' as const, customText: 'Takeaway' },
      { date: '2026-12-22', slot: 'dinner' as const, customText: 'Leftovers' },
    ];
    const board = emptyMealBoard();
    const slot = boardSlotAt(board, TODAY, 'dinner', plan, [], 'monday');
    expect(slot?.key).toBe('text:Takeaway');
    const cooked = cookBoardMeal(board, TODAY, 'dinner', 'monday', slot?.key);
    expect(boardSlotAt(cooked, TODAY, 'dinner', plan, [], 'monday')).toBeNull();
    const tomorrow = boardSlotAt(cooked, '2026-12-22', 'dinner', plan, [], 'monday');
    const afterTomorrow = cookBoardMeal(cooked, '2026-12-22', 'dinner', 'monday', tomorrow?.key);
    expect(mealBoardPlanLists(afterTomorrow, plan, [], ['2026-12-21', '2026-12-22'], ['dinner'], TODAY, 'monday').easy).toEqual([]);
  });

  it('setBoardAims clamps and returns the same state when unchanged', () => {
    const board = emptyMealBoard();
    expect(setBoardAims(board, { easy: 4 })).toBe(board);
    expect(setBoardAims(board, { easy: 6.7, effort: 100 }).aims).toEqual({ easy: 7, effort: 28 });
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
