/**
 * Migration 024: Garbage Day stores a list of bins.
 *
 * The module used to carry three fixed streams (trash, recycling, a custom one)
 * as separate flat fields. It now holds one `bins` list where each bin has its
 * own name, day, frequency, anchor date, colour and icon, plus a
 * `hideWhenNotDue` switch. This step turns every enabled stream into a bin,
 * keeps the highlight setting and any title switch, adds the hide switch off,
 * and removes the old flat fields. A module with no stream enabled gets an
 * empty list; the editor offers its Add button there.
 */

import type { ScreenConfiguration } from '@/types/config';
import { mapConfigScreens } from '@/lib/config-modules';

const LEGACY_KEYS = [
  'trashDay',
  'trashFrequency',
  'trashStartDate',
  'trashColor',
  'recyclingDay',
  'recyclingFrequency',
  'recyclingStartDate',
  'recyclingColor',
  'customDay',
  'customFrequency',
  'customStartDate',
  'customColor',
  'customLabel',
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stream(
  raw: Record<string, unknown>,
  id: string,
  name: string,
  icon: 'bin' | 'recycle' | 'leaf',
  keys: { day: string; frequency: string; startDate: string; color: string },
  fallbackColor: string,
): Record<string, unknown> | null {
  const day = typeof raw[keys.day] === 'number' ? (raw[keys.day] as number) : -1;
  if (day < 0) return null;
  return {
    id,
    name,
    day,
    frequency: raw[keys.frequency] === 'biweekly' ? 'biweekly' : 'weekly',
    startDate: typeof raw[keys.startDate] === 'string' ? (raw[keys.startDate] as string) : '',
    color: typeof raw[keys.color] === 'string' && raw[keys.color] ? (raw[keys.color] as string) : fallbackColor,
    icon,
  };
}

function migrateConfig(raw: Record<string, unknown>): Record<string, unknown> | null {
  const hasLegacy = LEGACY_KEYS.some((key) => key in raw);
  if (!hasLegacy) return null;

  let bins: unknown = raw.bins;
  if (!Array.isArray(bins)) {
    const customLabel = typeof raw.customLabel === 'string' && raw.customLabel.trim()
      ? raw.customLabel
      : 'Yard waste';
    bins = [
      stream(raw, 'bin-1', 'Trash', 'bin', {
        day: 'trashDay', frequency: 'trashFrequency', startDate: 'trashStartDate', color: 'trashColor',
      }, '#6ee7b7'),
      stream(raw, 'bin-2', 'Recycling', 'recycle', {
        day: 'recyclingDay', frequency: 'recyclingFrequency', startDate: 'recyclingStartDate', color: 'recyclingColor',
      }, '#93c5fd'),
      stream(raw, 'bin-3', customLabel, 'leaf', {
        day: 'customDay', frequency: 'customFrequency', startDate: 'customStartDate', color: 'customColor',
      }, '#fbbf24'),
    ].filter((bin): bin is Record<string, unknown> => bin !== null);
  }

  const next: Record<string, unknown> = { ...raw };
  for (const key of LEGACY_KEYS) delete next[key];
  next.bins = bins;
  next.hideWhenNotDue = typeof raw.hideWhenNotDue === 'boolean' ? raw.hideWhenNotDue : false;
  if (next.highlightMode !== 'day-of' && next.highlightMode !== 'day-before') {
    next.highlightMode = 'day-before';
  }
  return next;
}

export const v23ToV24 = {
  version: 24,
  description: 'Garbage Day stores its bins in a list',
  up: (config: ScreenConfiguration): ScreenConfiguration => ({
    ...config,
    ...mapConfigScreens(config, (screen) => {
      if (!isRecord(screen) || !Array.isArray(screen.modules)) return screen;
      let changed = false;
      const modules = screen.modules.map((mod) => {
        if (!isRecord(mod) || mod.type !== 'garbage-day' || !isRecord(mod.config)) return mod;
        const next = migrateConfig(mod.config);
        if (!next) return mod;
        changed = true;
        return { ...mod, config: next };
      });
      return changed ? { ...screen, modules } : screen;
    }),
    version: 24,
  }),
};
