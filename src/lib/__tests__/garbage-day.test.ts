import { describe, it, expect } from 'vitest';
import {
  MAX_GARBAGE_BINS,
  binColor,
  garbageDayLiveVisible,
  hasBinDueSoon,
  isBinActive,
  isBinCollectedOn,
  isBinHighlighted,
  newGarbageBin,
  nextCollectionDate,
} from '../garbage-day';
import { isModuleLiveVisible, passesModuleGates } from '../schedule';
import type { GarbageBin, GarbageDayConfig, ModuleInstance } from '@/types/config';

function bin(over: Partial<GarbageBin> = {}): GarbageBin {
  return {
    id: 'bin-1',
    name: 'Bin Day',
    day: 6,
    frequency: 'weekly',
    startDate: '',
    color: '#6ee7b7',
    icon: 'bin',
    ...over,
  };
}

function config(over: Partial<GarbageDayConfig> = {}): GarbageDayConfig {
  return { bins: [bin()], hideWhenNotDue: false, highlightMode: 'day-before', ...over };
}

// 2026-10-03 is a Saturday.
const SATURDAY = new Date(2026, 9, 3, 8, 0);
const FRIDAY = new Date(2026, 9, 2, 18, 0);
const WEDNESDAY = new Date(2026, 8, 30, 8, 0);

describe('garbage-day rules', () => {
  it('caps bins at 8', () => {
    expect(MAX_GARBAGE_BINS).toBe(8);
  });

  it('creates a bin from defaults with a unique id', () => {
    const a = newGarbageBin();
    const b = newGarbageBin();
    expect(a.id).not.toBe(b.id);
    expect(a.day).toBe(1);
    expect(a.icon).toBe('bin');
    expect(a.color).toBe('#6ee7b7');
  });

  it('falls back to the icon colour when a bin carries none', () => {
    expect(binColor(bin({ color: '', icon: 'leaf' }))).toBe('#fbbf24');
  });

  it('treats -1 as no collection day', () => {
    expect(isBinActive(bin({ day: -1 }))).toBe(false);
    expect(nextCollectionDate(bin({ day: -1 }), SATURDAY)).toBeNull();
  });

  it('finds today and next week for a weekly bin', () => {
    expect(isBinCollectedOn(bin(), SATURDAY)).toBe(true);
    expect(isBinCollectedOn(bin(), FRIDAY)).toBe(false);
    const next = nextCollectionDate(bin({ day: 3 }), SATURDAY);
    expect(next?.getDay()).toBe(3);
    expect(next?.getDate()).toBe(7);
  });

  it('skips the off week of an every-other-week bin', () => {
    const off = bin({ day: 6, frequency: 'biweekly', startDate: '2026-09-26' });
    expect(isBinCollectedOn(off, SATURDAY)).toBe(false);
    const next = nextCollectionDate(off, SATURDAY);
    expect(next?.getDate()).toBe(10);
  });

  it('highlights today and tomorrow in day-before mode, today only in day-of mode', () => {
    expect(isBinHighlighted(bin(), SATURDAY, 'day-before')).toBe(true);
    expect(isBinHighlighted(bin(), FRIDAY, 'day-before')).toBe(true);
    expect(isBinHighlighted(bin(), WEDNESDAY, 'day-before')).toBe(false);
    expect(isBinHighlighted(bin(), FRIDAY, 'day-of')).toBe(false);
  });

  it('reports a bin due only today or tomorrow', () => {
    expect(hasBinDueSoon(config(), SATURDAY)).toBe(true);
    expect(hasBinDueSoon(config(), FRIDAY)).toBe(true);
    expect(hasBinDueSoon(config(), WEDNESDAY)).toBe(false);
    expect(hasBinDueSoon({ bins: [bin({ day: -1 })] }, SATURDAY)).toBe(false);
  });

  it('hides the card only when the switch is on and no bin is due', () => {
    expect(garbageDayLiveVisible(config({ hideWhenNotDue: false }), WEDNESDAY)).toBe(true);
    expect(garbageDayLiveVisible(config({ hideWhenNotDue: true }), SATURDAY)).toBe(true);
    expect(garbageDayLiveVisible(config({ hideWhenNotDue: true }), WEDNESDAY)).toBe(false);
  });
});

describe('Garbage Day live gate', () => {
  const mod = (over: Partial<GarbageDayConfig> = {}): ModuleInstance => ({
    id: 'g1',
    type: 'garbage-day',
    position: { x: 0, y: 0 },
    size: { w: 350, h: 320 },
    zIndex: 1,
    config: config(over),
    style: {},
  }) as unknown as ModuleInstance;

  it('passes other module types through', () => {
    const clock = { ...mod(), type: 'clock', config: {} } as ModuleInstance;
    expect(isModuleLiveVisible(clock, WEDNESDAY)).toBe(true);
  });

  it('gates the module when hideWhenNotDue is on and no bin is due', () => {
    expect(passesModuleGates(mod({ hideWhenNotDue: true }), WEDNESDAY, new Map())).toBe(false);
    expect(passesModuleGates(mod({ hideWhenNotDue: true }), SATURDAY, new Map())).toBe(true);
    expect(passesModuleGates(mod({ hideWhenNotDue: false }), WEDNESDAY, new Map())).toBe(true);
  });
});
