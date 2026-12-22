import type { TodoData, TodoList, TodoListItem } from '@/types/todos';
import { addItemIfNew, createList } from './todo-actions';
import { fromISODate } from './meal-constants';

/** The name of the shared to-do list that holds thank-you notes from the meal board. */
export const THANKS_LIST_NAME = 'Thanks';

export interface MealThankInput {
  memberName: string;
  mealName: string;
  /** The day the meal was served, as `YYYY-MM-DD`. */
  date: string;
  /** Household formatting locale for the date in the sentence. */
  locale?: string;
  /** The recipe book meal, when the dish is still in the recipe book. */
  recipeId?: string;
}

/** The list the meal board adds thanks to: one named "Thanks", else one with the slug `thanks`. */
export function findThanksList(lists: readonly TodoList[]): TodoList | undefined {
  const byName = lists.find((list) => list.name.trim().toLowerCase() === THANKS_LIST_NAME.toLowerCase());
  return byName ?? lists.find((list) => list.slug === 'thanks');
}

/**
 * The line added to the Thanks list:
 * "[FamilyMemberName] was thankful for [Name of meal] on [date]."
 * The date is written out in the household's formatting locale.
 */
export function mealThankText({ memberName, mealName, date, locale }: MealThankInput): string {
  const day = formatThankDate(date, locale);
  return `${memberName.trim()} was thankful for ${mealName.trim()} on ${day}.`;
}

function formatThankDate(date: string, locale?: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  try {
    return fromISODate(date).toLocaleDateString(locale || 'en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  } catch {
    // A hand-edited locale that Intl cannot read falls back to the date itself.
    return date;
  }
}

/**
 * Put one thank on the Thanks list. The list is made when the household has
 * none yet. An identical line already waiting on the list is kept as one, so
 * a double tap does not write the same thank twice.
 */
export function addMealThankToTodos(
  data: TodoData,
  input: MealThankInput,
  now = new Date(),
): { data: TodoData; list: TodoList; item: TodoListItem } {
  let base = data;
  let list = findThanksList(data.lists);
  if (!list) {
    const created = createList(data, { name: THANKS_LIST_NAME }, now);
    base = created.data;
    list = created.list;
  }
  const added = addItemIfNew(base, list.id, {
    text: mealThankText(input),
    ...(input.recipeId ? { recipeId: input.recipeId } : {}),
  }, now);
  return { data: added.data, list, item: added.item };
}
