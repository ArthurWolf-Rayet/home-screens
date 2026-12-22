import type {
  MealBoardAims, MealBoardChoice, MealBoardChoiceOrigin, MealBoardCooked, MealBoardEffort, MealBoardMark, MealBoardState,
  MealBoardThanks, MealIngredient, MealSettings, MealSlotType, PlannedMeal, SavedMeal, WeekStartDay,
} from '@/types/config';
import { formatClockTime } from './clock-time';
import { groceryItemKey } from './grocery-checks';
import { SLOT_ORDER, fromISODate, getWeekRange, resolveMealWithEntry, toISODate } from './meal-constants';

/**
 * The rules of the meal board, as pure functions.
 *
 * The board is the family's two undated lists (Easy and Effort) plus what
 * they chose for today. The wall card, the chooser sheet and the phone all
 * read and edit it through these functions, so all three agree on what a
 * choice does, what is left on the lists, which list to suggest and when
 * something in the freezer has to come out.
 *
 * Every transform returns the state it was given, unchanged by identity, when
 * the edit changes nothing.
 */

export const BOARD_EFFORTS: readonly MealBoardEffort[] = ['easy', 'effort'];

/** How many meals from each list a household usually cooks in a week. */
export const DEFAULT_BOARD_AIMS: MealBoardAims = { easy: 4, effort: 3 };

/** Hours an ingredient that came home frozen needs to thaw, unless its row says otherwise. */
export const DEFAULT_THAW_HOURS = 12;

/** Most meals a week can aim for in one list; a bigger number is a typing slip. */
export const MAX_BOARD_AIM = 28;

/**
 * Suffix a plugin's shared-state key ends with to bring "what came home"
 * facts to the board: `plugin:<plugin id>:meal-came-home`.
 *
 * The value is JSON: `{ "items": [{ "name": "Chicken", "frozen": true, "useBy": "2026-12-24" }] }`.
 * `frozen` (or `inFreezer`) means the ingredient came home in the freezer and
 * needs taking out to thaw; `useBy` is its use-by date (`YYYY-MM-DD`).
 */
export const CAME_HOME_STATE_SUFFIX = ':meal-came-home';

export function emptyMealBoard(): MealBoardState {
  return { chosen: [], cooked: [], thanks: [], confirmed: [], marks: {}, aims: { ...DEFAULT_BOARD_AIMS } };
}

/** True for a plugin shared-state key that carries "what came home" facts. */
export function isCameHomeStateKey(key: string): boolean {
  return /^plugin:[^:]+:meal-came-home$/.test(key);
}

// ── Effort, week and checking ────────────────────────────────────────

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]?\d|2[0-3]):(\d{2})$/;

function isISODate(value: unknown): value is string {
  return typeof value === 'string' && ISO_DATE.test(value) && toISODate(fromISODate(value)) === value;
}

function isSlot(value: unknown): value is MealSlotType {
  return value === 'breakfast' || value === 'lunch' || value === 'dinner' || value === 'snack';
}

/**
 * Which list a meal sits in, from the recipe library's difficulty: medium and
 * hard are Effort, easy and unset are Easy.
 */
export function mealBoardEffort(meal: Pick<SavedMeal, 'difficulty'>): MealBoardEffort {
  return meal.difficulty === 'medium' || meal.difficulty === 'hard' ? 'effort' : 'easy';
}

/** The week a day belongs to, as the date that week starts on. */
export function boardWeekKey(date: string, weekStartDay: WeekStartDay): string {
  return getWeekRange(fromISODate(date), weekStartDay).start;
}

function isMealie(meal: Pick<SavedMeal, 'id'>): boolean {
  return meal.id.startsWith('mealie:');
}

// ── Stored state ─────────────────────────────────────────────────────

function normalizeMark(raw: unknown): MealBoardMark | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const mark: MealBoardMark = {};
  if (record.useFirst === true) mark.useFirst = true;
  if (isISODate(record.useBy)) mark.useBy = record.useBy;
  return mark.useFirst || mark.useBy ? mark : null;
}

function normalizeChoice(raw: unknown): MealBoardChoice | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const c = raw as Record<string, unknown>;
  if (!isISODate(c.date) || !isSlot(c.slot) || typeof c.mealId !== 'string' || !c.mealId) return null;
  const choice: MealBoardChoice = { date: c.date, slot: c.slot, mealId: c.mealId };
  if (c.from && typeof c.from === 'object' && !Array.isArray(c.from)) {
    const f = c.from as Record<string, unknown>;
    if (isISODate(f.date) && isSlot(f.slot)) choice.from = { date: f.date, slot: f.slot };
  }
  if (typeof c.time === 'string' && TIME.test(c.time)) choice.time = c.time;
  if (Array.isArray(c.takenOut)) {
    const keys = [...new Set(c.takenOut.filter((v): v is string => typeof v === 'string' && v.length > 0))];
    if (keys.length > 0) choice.takenOut = keys.slice(0, 80);
  }
  return choice;
}

/**
 * Coerce whatever arrived into a meal board. Anything not understood is left
 * out; a missing aim keeps its default. The same rules run on the server read
 * and on every client, so a stale or partial copy cannot break a surface.
 */
export function normalizeMealBoardState(raw: unknown): MealBoardState {
  const out = emptyMealBoard();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;

  if (Array.isArray(r.chosen)) {
    for (const item of r.chosen) {
      const choice = normalizeChoice(item);
      if (choice && !out.chosen.some((c) => c.date === choice.date && c.slot === choice.slot)) out.chosen.push(choice);
    }
  }
  if (Array.isArray(r.cooked)) {
    for (const item of r.cooked) {
      if (!item || typeof item !== 'object') continue;
      const c = item as Record<string, unknown>;
      if (isISODate(c.date) && isSlot(c.slot) && typeof c.mealId === 'string' && c.mealId
        && !out.cooked.some((x) => x.date === c.date && x.slot === c.slot)) {
        out.cooked.push({ date: c.date, slot: c.slot, mealId: c.mealId });
      }
    }
  }
  if (Array.isArray(r.confirmed)) {
    for (const item of r.confirmed) {
      if (!item || typeof item !== 'object') continue;
      const c = item as Record<string, unknown>;
      if (isISODate(c.date) && isSlot(c.slot) && typeof c.mealId === 'string' && c.mealId
        && !out.confirmed.some((x) => x.date === c.date && x.slot === c.slot)) {
        out.confirmed.push({ date: c.date, slot: c.slot, mealId: c.mealId });
      }
    }
  }
  if (Array.isArray(r.thanks)) {
    for (const item of r.thanks) {
      if (!item || typeof item !== 'object') continue;
      const t = item as Record<string, unknown>;
      if (isISODate(t.date) && isSlot(t.slot)
        && typeof t.memberName === 'string' && t.memberName.trim()
        && typeof t.mealName === 'string' && t.mealName.trim()
        && !out.thanks.some((x) => x.date === t.date && x.slot === t.slot)) {
        out.thanks.push({ date: t.date, slot: t.slot, memberName: t.memberName.trim(), mealName: t.mealName.trim() });
      }
    }
  }
  if (r.marks && typeof r.marks === 'object' && !Array.isArray(r.marks)) {
    for (const [mealId, value] of Object.entries(r.marks as Record<string, unknown>)) {
      const mark = normalizeMark(value);
      if (mealId && mark) out.marks[mealId] = mark;
    }
  }
  if (r.aims && typeof r.aims === 'object' && !Array.isArray(r.aims)) {
    const a = r.aims as Record<string, unknown>;
    const aim = (v: unknown, fallback: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.min(MAX_BOARD_AIM, Math.max(0, Math.round(v))) : fallback;
    out.aims = { easy: aim(a.easy, DEFAULT_BOARD_AIMS.easy), effort: aim(a.effort, DEFAULT_BOARD_AIMS.effort) };
  }
  if (r.lastPicked === 'easy' || r.lastPicked === 'effort') out.lastPicked = r.lastPicked;
  return out;
}

/**
 * Put the board in step with today: choices, cooked meals, confirmations and
 * thank-yous for days gone by are dropped. A meal cooked yesterday is gone, so
 * a new day shows that day's planned meals.
 */
export function settleMealBoard(board: MealBoardState, todayISO: string, _weekStartDay: WeekStartDay): MealBoardState {
  const chosen = board.chosen.filter((c) => c.date >= todayISO);
  const cooked = (board.cooked ?? []).filter((c) => c.date >= todayISO);
  const confirmed = (board.confirmed ?? []).filter((c) => c.date >= todayISO);
  // A thank-you lasts for its day only; the next day shows that day's plan.
  const thanks = (board.thanks ?? []).filter((t) => t.date >= todayISO);
  if (chosen.length === board.chosen.length && cooked.length === (board.cooked ?? []).length
    && confirmed.length === (board.confirmed ?? []).length && thanks.length === (board.thanks ?? []).length) return board;
  return { ...board, chosen, cooked, confirmed, thanks };
}

// ── What came home (from a plugin's shared state) ────────────────────

export interface CameHomeItem {
  name: string;
  /** Came home in the freezer and needs taking out to thaw. */
  frozen?: boolean;
  /** Use-by date, as `YYYY-MM-DD`. */
  useBy?: string;
}

export interface CameHomeFacts {
  items: CameHomeItem[];
}

export const NO_CAME_HOME: CameHomeFacts = Object.freeze({ items: [] });

/** Read the facts one plugin published: `{ items: [...] }` or a bare list. */
export function parseCameHomeFacts(raw: unknown): CameHomeFacts {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return NO_CAME_HOME;
    }
  }
  const list = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && Array.isArray((value as { items?: unknown }).items)
      ? (value as { items: unknown[] }).items
      : [];
  const items: CameHomeItem[] = [];
  for (const entry of list.slice(0, 500)) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    if (typeof e.name !== 'string' || !e.name.trim()) continue;
    const item: CameHomeItem = { name: e.name.trim() };
    if (e.frozen === true || e.inFreezer === true) item.frozen = true;
    if (isISODate(e.useBy)) item.useBy = e.useBy;
    if (item.frozen || item.useBy) items.push(item);
  }
  return items.length > 0 ? { items } : NO_CAME_HOME;
}

/**
 * All "what came home" facts from a shared-state snapshot: every plugin key
 * ending in `meal-came-home`, merged by item name (a later plugin wins on a
 * field it sets).
 */
export function cameHomeFactsFromState(
  entries: ReadonlyMap<string, { value: string }>,
): CameHomeFacts {
  const byKey = new Map<string, CameHomeItem>();
  for (const [key, entry] of entries) {
    if (!isCameHomeStateKey(key)) continue;
    for (const item of parseCameHomeFacts(entry.value).items) {
      const k = groceryItemKey(item.name);
      const prev = byKey.get(k);
      byKey.set(k, prev ? { ...prev, ...item } : item);
    }
  }
  const items = [...byKey.values()];
  return items.length > 0 ? { items } : NO_CAME_HOME;
}

/** What came home says about one ingredient name, by `groceryItemKey`. */
export function cameHomeItem(facts: CameHomeFacts, name: string): CameHomeItem | null {
  const k = groceryItemKey(name);
  if (!k) return null;
  return facts.items.find((item) => groceryItemKey(item.name) === k) ?? null;
}

// ── What a dish shows ────────────────────────────────────────────────

function ingredientNames(meal: Pick<SavedMeal, 'ingredients'>): string[] {
  return (meal.ingredients ?? [])
    .map((i) => (typeof i.name === 'string' ? i.name.trim() : ''))
    .filter((n) => n.length > 0);
}

/**
 * The short "what's in it" line for a dish: its description, else the first
 * line of its notes, else its first three ingredients. Null when it has none.
 */
export function whatsInIt(meal: Pick<SavedMeal, 'description' | 'notes' | 'ingredients'>): string | null {
  const described = meal.description?.trim();
  if (described) return described;
  for (const line of (meal.notes ?? '').split('\n')) {
    const trimmed = line.trim();
    if (trimmed) return trimmed;
  }
  const names = ingredientNames(meal).slice(0, 3);
  return names.length > 0 ? names.join(', ') : null;
}

/** The earliest use-by date the meal's ingredients carry in "what came home". */
export function cameHomeUseBy(meal: Pick<SavedMeal, 'ingredients'>, facts: CameHomeFacts): { date: string; name: string } | null {
  let best: { date: string; name: string } | null = null;
  for (const ing of meal.ingredients ?? []) {
    if (typeof ing.name !== 'string' || !ing.name.trim()) continue;
    const item = cameHomeItem(facts, ing.name);
    if (item?.useBy && (!best || item.useBy < best.date)) best = { date: item.useBy, name: item.name };
  }
  return best;
}

/** A dish's mark on the board: what the family set, and the earliest use-by date from either source. */
export interface BoardMealMarkView {
  useFirst: boolean;
  useBy: string | null;
  /** Where the use-by date came from: the family's mark or what came home. */
  useBySource: 'mark' | 'cameHome' | null;
}

export function boardMarkFor(
  meal: Pick<SavedMeal, 'id' | 'ingredients'>,
  board: MealBoardState,
  facts: CameHomeFacts,
): BoardMealMarkView {
  const mark = board.marks[meal.id];
  const came = cameHomeUseBy(meal, facts);
  const marked = mark?.useBy ?? null;
  let useBy: string | null = marked;
  let source: BoardMealMarkView['useBySource'] = marked ? 'mark' : null;
  if (came && (!marked || came.date < marked)) {
    useBy = came.date;
    source = 'cameHome';
  }
  return { useFirst: mark?.useFirst === true || !!came, useBy, useBySource: source };
}

// ── The two lists ────────────────────────────────────────────────────

export interface MealBoardRow {
  meal: SavedMeal;
  effort: MealBoardEffort;
  useFirst: boolean;
  useBy: string | null;
}

export interface MealBoardLists {
  easy: MealBoardRow[];
  effort: MealBoardRow[];
}

function byRowUrgency(a: MealBoardRow, b: MealBoardRow): number {
  if (a.useFirst !== b.useFirst) return a.useFirst ? -1 : 1;
  if (a.useBy && b.useBy && a.useBy !== b.useBy) return a.useBy < b.useBy ? -1 : 1;
  if (!!a.useBy !== !!b.useBy) return a.useBy ? -1 : 1;
  return a.meal.name.localeCompare(b.meal.name);
}

/**
 * The two lists the chooser offers: the family's saved meals split by effort,
 * leaving out meals chosen for a meal time (they sit in the chosen block).
 * "Use first" meals lead their list. Mealie recipes are not on the chooser's
 * lists. Cooking a meal does not take it off these lists: cooked belongs to a
 * meal time, not to the recipe.
 */
export function mealBoardLists(
  board: MealBoardState,
  savedMeals: readonly SavedMeal[],
  _todayISO: string,
  _weekStartDay: WeekStartDay,
  facts: CameHomeFacts = NO_CAME_HOME,
): MealBoardLists {
  const chosen = new Set(board.chosen.map((c) => c.mealId));
  const lists: MealBoardLists = { easy: [], effort: [] };
  for (const meal of savedMeals) {
    if (isMealie(meal) || chosen.has(meal.id)) continue;
    const effort = mealBoardEffort(meal);
    const mark = boardMarkFor(meal, board, facts);
    lists[effort].push({ meal, effort, useFirst: mark.useFirst, useBy: mark.useBy });
  }
  lists.easy.sort(byRowUrgency);
  lists.effort.sort(byRowUrgency);
  return lists;
}

// ── This week's plan, by effort ──────────────────────────────────────

export interface MealBoardPlanRow {
  meal: SavedMeal | null;
  name: string;
  effort: MealBoardEffort;
  date: string;
  slot: MealSlotType;
  useFirst: boolean;
  useBy: string | null;
}

export interface MealBoardPlanLists {
  easy: MealBoardPlanRow[];
  effort: MealBoardPlanRow[];
}

/** A stable key for a meal on the board: its saved id, else `text:<name>` for a typed meal. */
export function boardMealKey(
  meal: Pick<SavedMeal, 'id'> | null,
  planned: Pick<PlannedMeal, 'mealId'> | undefined,
  name: string | null,
): string | null {
  if (meal) return meal.id;
  if (planned?.mealId) return planned.mealId;
  const trimmed = name?.trim();
  return trimmed ? `text:${trimmed}` : null;
}

/**
 * This week's planned meals as the board's two lists, Easy and Effort, sorted
 * by day and meal time. Today's meal times sit in the chosen block instead, and
 * a meal time that was cooked is left out. Other days keep their meals, even
 * when the same dish is planned again. A meal's list comes from its difficulty
 * in the recipe library (`mealBoardEffort`).
 */
export function mealBoardPlanLists(
  board: MealBoardState,
  plan: readonly PlannedMeal[],
  savedMeals: readonly SavedMeal[],
  weekDates: readonly string[],
  slots: readonly MealSlotType[],
  todayISO: string,
  _weekStartDay: WeekStartDay,
  facts: CameHomeFacts = NO_CAME_HOME,
): MealBoardPlanLists {
  const lists: MealBoardPlanLists = { easy: [], effort: [] };
  for (const date of weekDates) {
    if (date === todayISO) continue;
    for (const slot of slots) {
      const resolved = resolveMealWithEntry(date, slot, plan as PlannedMeal[], savedMeals as SavedMeal[]);
      if (!resolved.name) continue;
      const key = boardMealKey(resolved.meal, resolved.planned, resolved.name);
      if (key && boardCookedAt(board, date, slot)?.mealId === key) continue;
      const effort = resolved.meal ? mealBoardEffort(resolved.meal) : 'easy';
      const mark = resolved.meal ? boardMarkFor(resolved.meal, board, facts) : { useFirst: false, useBy: null };
      lists[effort].push({
        meal: resolved.meal,
        name: resolved.name,
        effort,
        date,
        slot,
        useFirst: mark.useFirst,
        useBy: mark.useBy,
      });
    }
  }
  return lists;
}

/**
 * What one meal time of today shows: a board choice made for it, else the
 * meal planned for that day. Null when nothing is planned or that meal time
 * was cooked. `key` names the dish for confirmation.
 */
export interface BoardSlotMeal {
  meal: SavedMeal | null;
  name: string;
  effort: MealBoardEffort;
  planned?: PlannedMeal;
  choice?: MealBoardChoice;
  key: string;
  /** True when the dish comes straight from the plan, with no board choice. */
  fromPlan: boolean;
  confirmed: boolean;
}

export function boardSlotAt(
  board: MealBoardState,
  date: string,
  slot: MealSlotType,
  plan: readonly PlannedMeal[],
  savedMeals: readonly SavedMeal[],
  _weekStartDay: WeekStartDay,
): BoardSlotMeal | null {
  const cooked = boardCookedAt(board, date, slot);
  const choice = boardChoiceAt(board, date, slot);
  if (choice) {
    const meal = savedMeals.find((m) => m.id === choice.mealId) ?? null;
    if (meal && cooked?.mealId !== meal.id) {
      return {
        meal,
        name: meal.name,
        effort: mealBoardEffort(meal),
        planned: plan.find((p) => p.date === date && p.slot === slot),
        choice,
        key: meal.id,
        fromPlan: false,
        confirmed: boardConfirmedAt(board, date, slot, meal.id),
      };
    }
  }
  const resolved = resolveMealWithEntry(date, slot, plan as PlannedMeal[], savedMeals as SavedMeal[]);
  if (!resolved.name) return null;
  const key = boardMealKey(resolved.meal, resolved.planned, resolved.name);
  if (!key || cooked?.mealId === key) return null;
  return {
    meal: resolved.meal,
    name: resolved.name,
    effort: resolved.meal ? mealBoardEffort(resolved.meal) : 'easy',
    planned: resolved.planned,
    key,
    fromPlan: true,
    confirmed: boardConfirmedAt(board, date, slot, key),
  };
}

// ── Choices ──────────────────────────────────────────────────────────

export function boardChoiceAt(board: MealBoardState, date: string, slot: MealSlotType): MealBoardChoice | undefined {
  return board.chosen.find((c) => c.date === date && c.slot === slot);
}

/** The cooked record for one meal time of `date`, if that meal time was cooked. */
export function boardCookedAt(board: MealBoardState, date: string, slot: MealSlotType): MealBoardCooked | undefined {
  return (board.cooked ?? []).find((c) => c.date === date && c.slot === slot);
}

export interface BoardChoiceInput {
  date: string;
  slot: MealSlotType;
  mealId: string;
  /** The list the meal is in, for the next suggestion. */
  effort: MealBoardEffort;
  /** Serving time, when the slot has no usual one. */
  time?: string;
  /** The meal time the chosen meal left in this week's plan, when choosing swapped it. */
  from?: MealBoardChoiceOrigin;
}

/**
 * Choose a meal for one meal time of `date`. Any choice already made for that
 * meal time is replaced, and the same meal chosen for another meal time is
 * taken off there: a meal sits in one place. A repeated choice keeps the
 * "taken out" ticks it already had. A choice starts the meal time fresh, so a
 * cooked mark or thank-you for that meal time goes.
 */
export function chooseBoardMeal(board: MealBoardState, input: BoardChoiceInput): MealBoardState {
  const { date, slot, mealId, effort, time, from } = input;
  const existing = boardChoiceAt(board, date, slot);
  const next: MealBoardChoice = {
    date, slot, mealId,
    ...(time && TIME.test(time) ? { time } : existing?.mealId === mealId && existing.time ? { time: existing.time } : {}),
    ...(existing?.mealId === mealId
      ? existing.from ? { from: existing.from } : {}
      : from ? { from } : {}),
    ...(existing?.mealId === mealId && existing.takenOut?.length ? { takenOut: existing.takenOut } : {}),
  };
  const rest = board.chosen.filter((c) => c.mealId !== mealId && !(c.date === date && c.slot === slot));
  // A different meal is not confirmed yet: confirmation is for one dish.
  const confirmed = existing?.mealId === mealId
    ? board.confirmed
    : (board.confirmed ?? []).filter((c) => !(c.date === date && c.slot === slot));
  const cooked = (board.cooked ?? []).filter((c) => !(c.date === date && c.slot === slot));
  const thanks = (board.thanks ?? []).filter((t) => !(t.date === date && t.slot === slot));
  const cleared = cooked.length !== (board.cooked ?? []).length || thanks.length !== (board.thanks ?? []).length;
  if (existing && existing.mealId === mealId && existing.time === next.time && !cleared) {
    if (board.lastPicked === effort) return board;
    return { ...board, lastPicked: effort };
  }
  return { ...board, chosen: [...rest, next], confirmed, cooked, thanks, lastPicked: effort };
}

/** Take back the choice for one meal time: the meal returns to its list. */
export function unchooseBoardMeal(board: MealBoardState, date: string, slot: MealSlotType): MealBoardState {
  const next = board.chosen.filter((c) => !(c.date === date && c.slot === slot));
  const confirmed = (board.confirmed ?? []).filter((c) => !(c.date === date && c.slot === slot));
  if (next.length === board.chosen.length && confirmed.length === (board.confirmed ?? []).length) return board;
  return { ...board, chosen: next, confirmed };
}

export interface BoardPlanSwap {
  plan: PlannedMeal[];
  /** The meal time the chosen meal left, when it was planned elsewhere in the week. */
  from?: MealBoardChoiceOrigin;
}

type PlanMainDish = { mealId: string } | { customText: string };

function planMainDish(entry: PlannedMeal | undefined): PlanMainDish | null {
  if (!entry) return null;
  if (entry.mealId) return { mealId: entry.mealId };
  const typed = entry.customText?.trim();
  return typed ? { customText: typed } : null;
}

/** Put a main dish in one plan slot, keeping its time, note and courses; null clears the main dish. */
function putPlanMainDish(
  plan: PlannedMeal[],
  date: string,
  slot: MealSlotType,
  dish: PlanMainDish | null,
): PlannedMeal[] {
  const existing = plan.find((p) => p.date === date && p.slot === slot);
  const rest = plan.filter((p) => !(p.date === date && p.slot === slot));
  if (!dish) {
    if (!existing) return plan;
    if (!existing.courses?.length) return rest;
    const kept: PlannedMeal = { ...existing };
    delete kept.mealId;
    delete kept.customText;
    return [...rest, kept];
  }
  const next: PlannedMeal = { ...(existing ?? {}), date, slot, ...dish };
  if ('mealId' in dish) delete next.customText;
  else delete next.mealId;
  return [...rest, next];
}

/**
 * Swap one of this week's planned meals into `date` at `slot`. When the meal is
 * planned somewhere else in `weekDates`, the meal it replaces takes that place
 * (the nearest day first, then meal-time order), so both meals stay on the
 * week's plan. `from` names the place the chosen meal left, so taking the
 * choice back can reverse the swap.
 */
export function swapBoardPlan(
  plan: readonly PlannedMeal[],
  date: string,
  slot: MealSlotType,
  mealId: string,
  weekDates: readonly string[],
): BoardPlanSwap {
  const current = plan as PlannedMeal[];
  const target = current.find((p) => p.date === date && p.slot === slot);
  if (target?.mealId === mealId) return { plan: current };
  let source: PlannedMeal | undefined;
  for (const day of weekDates) {
    for (const time of SLOT_ORDER) {
      if (day === date && time === slot) continue;
      const entry = current.find((p) => p.date === day && p.slot === time);
      if (entry?.mealId === mealId) { source = entry; break; }
    }
    if (source) break;
  }
  if (!source) {
    const next = putPlanMainDish(current, date, slot, { mealId });
    return next === current ? { plan: current } : { plan: next };
  }
  const displaced = planMainDish(target);
  let next = putPlanMainDish(current, date, slot, { mealId });
  next = putPlanMainDish(next, source.date, source.slot, displaced);
  return { plan: next, from: { date: source.date, slot: source.slot } };
}

/**
 * Put a board swap back the way it was: the chosen meal returns to the meal
 * time it came from and the meal it replaced returns to `date` at `slot`. Only
 * while the chosen meal is still the one there; anything planned since stays.
 */
export function undoBoardPlanSwap(
  plan: readonly PlannedMeal[],
  choice: Pick<MealBoardChoice, 'date' | 'slot' | 'mealId' | 'from'>,
): PlannedMeal[] {
  const from = choice.from;
  const current = plan as PlannedMeal[];
  if (!from) return current;
  const target = current.find((p) => p.date === choice.date && p.slot === choice.slot);
  if (target?.mealId !== choice.mealId) return current;
  const other = current.find((p) => p.date === from.date && p.slot === from.slot);
  if (other?.mealId === choice.mealId) return current;
  let next = putPlanMainDish(current, choice.date, choice.slot, planMainDish(other));
  next = putPlanMainDish(next, from.date, from.slot, { mealId: choice.mealId });
  return next;
}

/** Change or clear the serving time a choice carries (asked when the slot has no usual time). */
export function setBoardChoiceTime(board: MealBoardState, date: string, slot: MealSlotType, time: string | undefined): MealBoardState {
  const choice = boardChoiceAt(board, date, slot);
  const nextTime = time && TIME.test(time) ? time : undefined;
  if (!choice || choice.time === nextTime) return board;
  const next: MealBoardChoice = { ...choice };
  if (nextTime) next.time = nextTime;
  else delete next.time;
  return { ...board, chosen: board.chosen.map((c) => (c === choice ? next : c)) };
}

/** Tick or untick one ingredient as taken out of the freezer to thaw. */
export function toggleBoardTakenOut(board: MealBoardState, date: string, slot: MealSlotType, itemKey: string): MealBoardState {
  const choice = boardChoiceAt(board, date, slot);
  if (!choice || !itemKey) return board;
  const current = choice.takenOut ?? [];
  const has = current.includes(itemKey);
  const takenOut = has ? current.filter((k) => k !== itemKey) : [...current, itemKey];
  const next: MealBoardChoice = { ...choice };
  if (takenOut.length > 0) next.takenOut = takenOut;
  else delete next.takenOut;
  return { ...board, chosen: board.chosen.map((c) => (c === choice ? next : c)) };
}

/**
 * Mark one meal time cooked: its choice goes, its mark is cleared, and that
 * meal time stays blank for the rest of the day. Other days keep their meals,
 * even when the same dish is planned again. `mealKey` names the dish when it
 * came from the plan and had no board choice (the saved meal's id, or
 * `text:<name>` for a typed meal).
 */
export function cookBoardMeal(
  board: MealBoardState,
  date: string,
  slot: MealSlotType,
  mealKey?: string,
): MealBoardState {
  const choice = boardChoiceAt(board, date, slot);
  const cookedId = choice?.mealId ?? mealKey;
  if (!cookedId) return board;
  const marks = { ...board.marks };
  delete marks[cookedId];
  const cooked = [
    ...(board.cooked ?? []).filter((c) => !(c.date === date && c.slot === slot)),
    { date, slot, mealId: cookedId },
  ];
  return {
    ...board,
    chosen: choice ? board.chosen.filter((c) => c !== choice) : board.chosen,
    cooked,
    confirmed: (board.confirmed ?? []).filter((c) => !(c.date === date && c.slot === slot)),
    marks,
  };
}

export interface BoardThanksInput {
  date: string;
  slot: MealSlotType;
  memberName: string;
  mealName: string;
}

/** Put the thank-you in a meal time after its meal was cooked; a later thank replaces it. */
export function recordBoardThanks(board: MealBoardState, input: BoardThanksInput): MealBoardState {
  const memberName = typeof input.memberName === 'string' ? input.memberName.trim() : '';
  const mealName = typeof input.mealName === 'string' ? input.mealName.trim() : '';
  if (!isISODate(input.date) || !isSlot(input.slot) || !memberName || !mealName) return board;
  const entry: MealBoardThanks = { date: input.date, slot: input.slot, memberName, mealName };
  const rest = (board.thanks ?? []).filter((t) => !(t.date === entry.date && t.slot === entry.slot));
  return { ...board, thanks: [...rest, entry] };
}

/** The thank-you for one meal time of `date`, shown until that day ends. */
export function boardThanksAt(board: MealBoardState, date: string, slot: MealSlotType): MealBoardThanks | undefined {
  return (board.thanks ?? []).find((t) => t.date === date && t.slot === slot);
}

// ── Confirming a meal ────────────────────────────────────────────────

/** True when `mealId` is confirmed for that meal time. */
export function boardConfirmedAt(board: MealBoardState, date: string, slot: MealSlotType, mealId: string): boolean {
  return (board.confirmed ?? []).some((c) => c.date === date && c.slot === slot && c.mealId === mealId);
}

/** Tick or untick a meal as confirmed for one meal time. */
export function setBoardConfirmed(
  board: MealBoardState,
  date: string,
  slot: MealSlotType,
  mealId: string,
  confirmed: boolean,
): MealBoardState {
  if (!mealId) return board;
  const current = board.confirmed ?? [];
  const has = current.some((c) => c.date === date && c.slot === slot && c.mealId === mealId);
  if (confirmed === has) return board;
  if (confirmed) {
    return {
      ...board,
      confirmed: [
        ...current.filter((c) => !(c.date === date && c.slot === slot)),
        { date, slot, mealId },
      ],
    };
  }
  return { ...board, confirmed: current.filter((c) => !(c.date === date && c.slot === slot)) };
}

// ── Marks and aims ───────────────────────────────────────────────────

/** Set what the family marked on a meal: use first, an optional use-by date, or neither to clear it. */
export function setBoardMark(board: MealBoardState, mealId: string, mark: MealBoardMark): MealBoardState {
  const useFirst = mark.useFirst === true;
  const useBy = isISODate(mark.useBy) ? mark.useBy : undefined;
  const current = board.marks[mealId];
  const next: MealBoardMark = { ...(useFirst ? { useFirst: true } : {}), ...(useBy ? { useBy } : {}) };
  const marks = { ...board.marks };
  if (!useFirst && !useBy) {
    if (!current) return board;
    delete marks[mealId];
  } else {
    if (current?.useFirst === next.useFirst && current?.useBy === next.useBy) return board;
    marks[mealId] = next;
  }
  return { ...board, marks };
}

/** Set the weekly aims for the two lists. Values are clamped to whole numbers from 0 to `MAX_BOARD_AIM`. */
export function setBoardAims(board: MealBoardState, aims: Partial<MealBoardAims>): MealBoardState {
  const clamp = (v: number | undefined, fallback: number) => {
    if (v === undefined || !Number.isFinite(v)) return fallback;
    return Math.min(MAX_BOARD_AIM, Math.max(0, Math.round(v)));
  };
  const next: MealBoardAims = { easy: clamp(aims.easy, board.aims.easy), effort: clamp(aims.effort, board.aims.effort) };
  if (next.easy === board.aims.easy && next.effort === board.aims.effort) return board;
  return { ...board, aims: next };
}

// ── Which list to suggest ────────────────────────────────────────────

export interface BoardSuggestion {
  effort: MealBoardEffort;
  /** Why: a meal marked "Use first" leads, or the list with more left against its aim. */
  reason: 'use-first' | 'aim' | 'turn';
}

/**
 * Which list the chooser suggests picking from. Never blocks a choice; the
 * other list stays offered beside it.
 *
 * 1. A list with a "Use first" meal, the one whose most urgent meal runs out
 *    soonest.
 * 2. Else the list with the larger share of its meals still left against its
 *    aim (an aim of 0 is off and is not counted).
 * 3. Else the list not picked from last; if that is not known, the longer list.
 * An empty list is never suggested.
 */
export function suggestBoardList(
  lists: MealBoardLists,
  aims: MealBoardAims,
  lastPicked: MealBoardEffort | undefined,
): BoardSuggestion | null {
  const options = BOARD_EFFORTS.filter((effort) => lists[effort].length > 0);
  if (options.length === 0) return null;
  if (options.length === 1) return { effort: options[0], reason: 'turn' };

  const urgency = (effort: MealBoardEffort): string | null => {
    const useFirst = lists[effort].filter((r) => r.useFirst);
    if (useFirst.length === 0) return null;
    return useFirst.map((r) => r.useBy ?? '9999-12-31').sort()[0];
  };
  const urgent = options.map((effort) => ({ effort, date: urgency(effort) })).filter((o) => o.date !== null);
  if (urgent.length > 0) {
    urgent.sort((a, b) => (a.date! < b.date! ? -1 : a.date! > b.date! ? 1 : 0));
    return { effort: urgent[0].effort, reason: 'use-first' };
  }

  const share = (effort: MealBoardEffort): number | null => {
    const aim = aims[effort];
    return aim > 0 ? lists[effort].length / aim : null;
  };
  const a = share('easy');
  const b = share('effort');
  if (a !== null && b !== null && a !== b) return { effort: a > b ? 'easy' : 'effort', reason: 'aim' };
  if (a !== null && b === null) return { effort: 'easy', reason: 'aim' };
  if (a === null && b !== null) return { effort: 'effort', reason: 'aim' };

  if (lastPicked) return { effort: lastPicked === 'easy' ? 'effort' : 'easy', reason: 'turn' };
  if (lists.easy.length !== lists.effort.length) {
    return { effort: lists.easy.length > lists.effort.length ? 'easy' : 'effort', reason: 'turn' };
  }
  return { effort: 'easy', reason: 'turn' };
}

// ── Taking things out of the freezer ─────────────────────────────────

export interface BoardThawItem {
  /** The ingredient's key (`groceryItemKey`): what "Taken out" ticks. */
  key: string;
  /** The ingredient's name, as the recipe spells it. */
  name: string;
  /** How long it needs to thaw. */
  hours: number;
  /** Whether it has been ticked as taken out. */
  takenOut: boolean;
  /** Serving time of the meal, or null when neither the slot nor the household set one. */
  servingTime: string | null;
  /** Time to take it out, as `HH:MM`; null without a serving time. */
  outAt: string | null;
  /** True when the time to take it out falls on the day before. */
  dayBefore: boolean;
  /** True when the time to take it out has already passed today. */
  late: boolean;
}

function minutesOf(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function clockOf(minutes: number): string {
  const wrapped = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`;
}

export interface ThawInput {
  meal: Pick<SavedMeal, 'ingredients'>;
  /** The choice for the meal, when one was made (it may carry its own time and ticks). */
  choice?: MealBoardChoice;
  slot: MealSlotType;
  settings: Pick<MealSettings, 'defaultSlotTimes'>;
  facts: CameHomeFacts;
  /** Today's date, to tell a passed time; the household's clock in minutes after midnight. */
  todayISO: string;
  nowMinutes: number;
}

/**
 * What has to come out of the freezer for a meal: each ingredient "what came
 * home" says is frozen, when to take it out (serving time minus its thaw
 * hours) and whether that time has passed. Empty when nothing is frozen, or
 * when no "what came home" facts have arrived.
 */
export function boardThawItems({ meal, choice, slot, settings, facts, todayISO, nowMinutes }: ThawInput): BoardThawItem[] {
  const servingTime = choice?.time ?? settings.defaultSlotTimes[slot] ?? null;
  const date = choice?.date ?? todayISO;
  const out: BoardThawItem[] = [];
  for (const ing of meal.ingredients ?? []) {
    if (typeof ing.name !== 'string' || !ing.name.trim()) continue;
    const item = cameHomeItem(facts, ing.name);
    if (!item?.frozen) continue;
    const key = groceryItemKey(ing.name);
    if (out.some((i) => i.key === key)) continue;
    const hours = typeof ing.thawHours === 'number' && Number.isFinite(ing.thawHours) && ing.thawHours > 0
      ? ing.thawHours
      : DEFAULT_THAW_HOURS;
    const takenOut = choice?.takenOut?.includes(key) === true;
    if (!servingTime) {
      out.push({ key, name: ing.name.trim(), hours, takenOut, servingTime: null, outAt: null, dayBefore: false, late: false });
      continue;
    }
    const deadline = minutesOf(servingTime) - hours * 60;
    const dayBefore = deadline < 0;
    const late = date === todayISO && nowMinutes > deadline;
    out.push({
      key, name: ing.name.trim(), hours, takenOut, servingTime,
      outAt: clockOf(deadline), dayBefore, late,
    });
  }
  return out;
}

/** Ingredient rows a saved meal carries with a usable name (for forms and lists). */
export function namedIngredients(meal: Pick<SavedMeal, 'ingredients'>): MealIngredient[] {
  return (meal.ingredients ?? []).filter((i) => typeof i.name === 'string' && i.name.trim() !== '');
}

/** A deadline time in display form (`formatMealTime` with the household's format and locale). */
export function formatBoardTime(time: string | null, format: '12h' | '24h', locale: string): string {
  return time ? formatClockTime(time, format, locale) : '';
}
