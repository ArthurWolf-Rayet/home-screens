import { describe, expect, it } from 'vitest';
import type { TodoData } from '@/types/todos';
import { addMealThankToTodos, findThanksList, mealThankText } from '../meal-thanks';

const NOW = new Date('2026-12-21T18:30:00.000Z');

describe('mealThankText', () => {
  it('writes the person, the meal and the date in one sentence', () => {
    expect(mealThankText({
      memberName: 'Ava',
      mealName: 'Tacos',
      date: '2026-12-21',
      locale: 'en-US',
    })).toBe('Ava was thankful for Tacos on December 21, 2026.');
  });

  it('uses the household locale for the date', () => {
    expect(mealThankText({
      memberName: 'Ava',
      mealName: 'Tacos',
      date: '2026-12-21',
      locale: 'de-DE',
    })).toBe('Ava was thankful for Tacos on 21. Dezember 2026.');
  });
});

describe('addMealThankToTodos', () => {
  it('adds the thank to the existing Thanks list', () => {
    const before: TodoData = {
      lists: [
        {
          id: 'l1', name: 'Shopping', slug: 'shopping', items: [], repeat: 'never',
          createdAt: NOW.toISOString(), updatedAt: NOW.toISOString(),
        },
        {
          id: 'l2', name: 'thanks', slug: 'thanks', items: [], repeat: 'never',
          createdAt: NOW.toISOString(), updatedAt: NOW.toISOString(),
        },
      ],
    };
    const result = addMealThankToTodos(before, {
      memberName: 'Ava', mealName: 'Tacos', date: '2026-12-21', locale: 'en-US',
    }, NOW);
    expect(result.list.id).toBe('l2');
    expect(result.data.lists.find((l) => l.id === 'shopping')?.items).toHaveLength(0);
    expect(result.data.lists.find((l) => l.id === 'l2')?.items.map((i) => i.text))
      .toEqual(['Ava was thankful for Tacos on December 21, 2026.']);
  });

  it('keeps the recipe id when the meal is in the recipe book, and leaves it out for plain text', () => {
    const withRecipe = addMealThankToTodos({ lists: [] }, {
      memberName: 'Ava', mealName: 'Tacos', date: '2026-12-21', locale: 'en-US', recipeId: 'meal-1',
    }, NOW);
    expect(withRecipe.data.lists[0].items[0].recipeId).toBe('meal-1');
    const plain = addMealThankToTodos({ lists: [] }, {
      memberName: 'Ava', mealName: 'Takeaway', date: '2026-12-21', locale: 'en-US',
    }, NOW);
    expect(plain.data.lists[0].items[0].recipeId).toBeUndefined();
  });

  it('makes the Thanks list when there is none yet', () => {
    const result = addMealThankToTodos({ lists: [] }, {
      memberName: 'Ava', mealName: 'Tacos', date: '2026-12-21', locale: 'en-US',
    }, NOW);
    expect(result.list.name).toBe('Thanks');
    expect(result.list.slug).toBe('thanks');
    expect(result.data.lists).toHaveLength(1);
    expect(result.data.lists[0].items[0].text).toBe('Ava was thankful for Tacos on December 21, 2026.');
  });

  it('finds the list by slug when the name has a different case', () => {
    const list = findThanksList([{ id: 'x', name: 'THANKS', slug: 'thanks', items: [], repeat: 'never', createdAt: '', updatedAt: '' }]);
    expect(list?.id).toBe('x');
  });
});
