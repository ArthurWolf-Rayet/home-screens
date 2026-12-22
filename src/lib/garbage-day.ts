/**
 * The rules of the Garbage Day module: when a bin is collected, when it is
 * due, and whether the card belongs on a display right now.
 *
 * Pure functions shared by the wall module, the editor panel, the module's
 * live gate (`schedule.ts`) and the status chip (`module-status.ts`), so all
 * four agree about the same config.
 */

import type {
  GarbageBin,
  GarbageBinIcon,
  GarbageDayConfig,
  GarbageFrequency,
} from '@/types/config';

/** The most bins one Garbage Day module can hold. */
export const MAX_GARBAGE_BINS = 8;

/** The three icons a bin can choose, in picker order. */
export const GARBAGE_BIN_ICONS: readonly GarbageBinIcon[] = ['bin', 'recycle', 'leaf'];

/** Starting colour for each icon, also the fallback when a bin carries none. */
export const GARBAGE_BIN_DEFAULT_COLORS: Record<GarbageBinIcon, string> = {
  bin: '#6ee7b7',
  recycle: '#93c5fd',
  leaf: '#fbbf24',
};

/** The day every new bin starts on: Monday. */
export const GARBAGE_DEFAULT_DAY = 1;

/** A new bin with only its id set. Callers fill in the name and day. */
export function newGarbageBin(over: Partial<GarbageBin> = {}): GarbageBin {
  const icon = over.icon ?? 'bin';
  return {
    id: over.id ?? `bin-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: over.name ?? '',
    day: over.day ?? GARBAGE_DEFAULT_DAY,
    frequency: over.frequency ?? 'weekly',
    startDate: over.startDate ?? '',
    color: over.color ?? GARBAGE_BIN_DEFAULT_COLORS[icon],
    icon,
  };
}

/** True when the bin has a collection day chosen. */
export function isBinActive(bin: Pick<GarbageBin, 'day'>): boolean {
  return bin.day >= 0 && bin.day <= 6;
}

/** The bin's icon colour, falling back to the icon's own default. */
export function binColor(bin: Pick<GarbageBin, 'color' | 'icon'>): string {
  return bin.color || GARBAGE_BIN_DEFAULT_COLORS[bin.icon] || GARBAGE_BIN_DEFAULT_COLORS.bin;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

/**
 * Determines if a given date falls on a collection week.
 * For biweekly: counts weeks since the anchor date; even weeks = collection week.
 */
export function isCollectionWeek(
  now: Date,
  scheduleDay: number,
  frequency: GarbageFrequency,
  startDate: string,
): boolean {
  if (frequency === 'weekly') return true;
  if (!startDate) return true; // no anchor set, assume every week

  // Normalize both dates to the start of their respective weeks (by schedule day)
  // so we compare whole-week offsets.
  const anchor = new Date(startDate + 'T00:00:00');
  if (isNaN(anchor.getTime())) return true;

  // Get the most recent occurrence of scheduleDay for both dates
  const getWeekStart = (d: Date) => {
    const copy = new Date(d);
    const diff = (copy.getDay() - scheduleDay + 7) % 7;
    copy.setDate(copy.getDate() - diff);
    copy.setHours(0, 0, 0, 0);
    return copy;
  };

  const anchorWeek = getWeekStart(anchor);
  const currentWeek = getWeekStart(now);

  const diffMs = currentWeek.getTime() - anchorWeek.getTime();
  const diffWeeks = Math.round(diffMs / (7 * 24 * 60 * 60 * 1000));

  return diffWeeks % 2 === 0;
}

/** True when the bin is collected on the calendar day of `date`. */
export function isBinCollectedOn(bin: GarbageBin, date: Date): boolean {
  if (!isBinActive(bin)) return false;
  if (date.getDay() !== bin.day) return false;
  return isCollectionWeek(date, bin.day, bin.frequency ?? 'weekly', bin.startDate ?? '');
}

/**
 * The next day this bin is collected, counting today, or null when the bin has
 * no collection day set. Looks two weeks ahead, which is enough for both
 * weekly and every-other-week bins.
 */
export function nextCollectionDate(bin: GarbageBin, now: Date): Date | null {
  if (!isBinActive(bin)) return null;
  for (let i = 0; i <= 14; i++) {
    const day = addDays(now, i);
    if (isBinCollectedOn(bin, day)) return day;
  }
  return null;
}

/** How many days from today the bin is next collected, or null when it has no day. */
export function daysUntilNextCollection(bin: GarbageBin, now: Date): number | null {
  if (!isBinActive(bin)) return null;
  for (let i = 0; i <= 14; i++) {
    if (isBinCollectedOn(bin, addDays(now, i))) return i;
  }
  return null;
}

/**
 * True when the bin is highlighted right now: in `day-of` mode that means it is
 * collected today; in `day-before` mode it means today or tomorrow.
 */
export function isBinHighlighted(
  bin: GarbageBin,
  now: Date,
  mode: 'day-of' | 'day-before',
): boolean {
  if (!isBinActive(bin)) return false;
  if (isBinCollectedOn(bin, now)) return true;
  if (mode === 'day-of') return false;
  return isBinCollectedOn(bin, addDays(now, 1));
}

/** True when at least one bin is collected today or tomorrow. */
export function hasBinDueSoon(config: Partial<Pick<GarbageDayConfig, 'bins'>> | undefined, now: Date): boolean {
  const bins = config?.bins ?? [];
  const tomorrow = addDays(now, 1);
  return bins.some(
    (bin) => isBinActive(bin) && (isBinCollectedOn(bin, now) || isBinCollectedOn(bin, tomorrow)),
  );
}

/**
 * Whether the module may render on a display right now. With the hide switch
 * off the card is always shown; with it on, the card is shown only while a bin
 * is collected today or tomorrow.
 */
export function garbageDayLiveVisible(
  config: Partial<Pick<GarbageDayConfig, 'bins' | 'hideWhenNotDue'>> | undefined,
  now: Date,
): boolean {
  if (!config?.hideWhenNotDue) return true;
  return hasBinDueSoon(config, now);
}
