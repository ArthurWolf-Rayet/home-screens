'use client';

import { Plus, Trash2 } from 'lucide-react';
import ColorPicker from '@/components/ui/ColorPicker';
import FieldHint from '@/components/ui/FieldHint';
import LabeledField from '@/components/ui/LabeledField';
import LabeledInput from '@/components/ui/LabeledInput';
import LabeledSelect from '@/components/ui/LabeledSelect';
import Toggle from '@/components/ui/Toggle';
import { FOCUS_RING_CLASS, INPUT_CLASS } from '@/components/ui/input-classes';
import BinGlyph from '@/components/garbage-day/BinGlyph';
import { useModuleConfig } from '@/hooks/useModuleConfig';
import { useTranslate } from '@/i18n';
import type { ModuleInstance, GarbageDayConfig, GarbageBin, GarbageBinIcon } from '@/types/config';
import {
  GARBAGE_BIN_DEFAULT_COLORS,
  GARBAGE_BIN_ICONS,
  MAX_GARBAGE_BINS,
  binColor,
  newGarbageBin,
} from '@/lib/garbage-day';

export function GarbageDayConfigSection({ mod, screenId }: { mod: ModuleInstance; screenId: string }) {
  const t = useTranslate('editor');
  const tCore = useTranslate('core');
  const { config: c, set } = useModuleConfig<Partial<GarbageDayConfig>>(mod, screenId);

  const FREQUENCY_OPTIONS = [
    { value: 'weekly', label: t('configSections.garbage-day.frequencyWeekly') },
    { value: 'biweekly', label: t('configSections.garbage-day.frequencyBiweekly') },
  ] as const;

  const HIGHLIGHT_OPTIONS = [
    { value: 'day-before', label: t('configSections.garbage-day.highlightDayBefore') },
    { value: 'day-of', label: t('configSections.garbage-day.highlightDayOf') },
  ] as const;

  const dayOptions = [
    { label: t('configSections.garbage-day.dayNotSet'), value: '-1' },
    { label: tCore('days.sunday'), value: '0' },
    { label: tCore('days.monday'), value: '1' },
    { label: tCore('days.tuesday'), value: '2' },
    { label: tCore('days.wednesday'), value: '3' },
    { label: tCore('days.thursday'), value: '4' },
    { label: tCore('days.friday'), value: '5' },
    { label: tCore('days.saturday'), value: '6' },
  ];

  const ICON_OPTIONS: Array<{ value: GarbageBinIcon; label: string }> = [
    { value: 'bin', label: t('configSections.garbage-day.iconBin') },
    { value: 'recycle', label: t('configSections.garbage-day.iconRecycle') },
    { value: 'leaf', label: t('configSections.garbage-day.iconLeaf') },
  ];

  const bins = c.bins ?? [];
  const atMax = bins.length >= MAX_GARBAGE_BINS;

  const updateBin = (id: string, patch: Partial<GarbageBin>) => {
    set({ bins: bins.map((bin) => (bin.id === id ? { ...bin, ...patch } : bin)) });
  };

  const removeBin = (id: string) => {
    set({ bins: bins.filter((bin) => bin.id !== id) });
  };

  const addBin = () => {
    if (atMax) return;
    set({ bins: [...bins, newGarbageBin()] });
  };

  return (
    <>
      {bins.map((bin, index) => {
        const name = bin.name.trim() || t('configSections.garbage-day.defaultBinName');
        return (
          <div key={bin.id} className="space-y-1.5 pb-2 border-b border-hs-border last:border-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-hs-text-body truncate">
                {t('configSections.garbage-day.binHeading', { n: index + 1 })}
              </span>
              {bins.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeBin(bin.id)}
                  aria-label={t('configSections.garbage-day.removeBin')}
                  title={t('configSections.garbage-day.removeBin')}
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-hs-text-muted hover:text-hs-danger transition-colors ${FOCUS_RING_CLASS}`}
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  {t('configSections.garbage-day.removeBin')}
                </button>
              )}
            </div>

            <LabeledInput
              label={t('configSections.garbage-day.binName')}
              value={bin.name}
              placeholder={t('configSections.garbage-day.defaultBinName')}
              onChange={(v) => updateBin(bin.id, { name: v })}
            />

            <LabeledField label={t('configSections.garbage-day.collectionDay')}>
              <select
                className={INPUT_CLASS}
                value={String(bin.day ?? -1)}
                onChange={(e) => updateBin(bin.id, { day: Number(e.target.value) })}
              >
                {dayOptions.map((d) => (
                  <option key={d.value} value={d.value}>{d.label}</option>
                ))}
              </select>
            </LabeledField>

            <LabeledSelect
              label={t('configSections.garbage-day.frequency')}
              value={bin.frequency ?? 'weekly'}
              onChange={(v) => updateBin(bin.id, { frequency: v as GarbageBin['frequency'] })}
              options={FREQUENCY_OPTIONS}
            />
            {bin.frequency === 'biweekly' && (
              <LabeledField
                label={t('configSections.garbage-day.knownDateLabel', { label: name.toLowerCase() })}
                hint={t('configSections.garbage-day.knownDateHelp', { label: name.toLowerCase() })}
              >
                <input
                  type="date"
                  className={INPUT_CLASS}
                  value={bin.startDate ?? ''}
                  onChange={(e) => updateBin(bin.id, { startDate: e.target.value })}
                />
              </LabeledField>
            )}

            <LabeledField label={t('configSections.garbage-day.icon')}>
              <div className="flex items-center gap-1.5" role="group" aria-label={t('configSections.garbage-day.icon')}>
                {ICON_OPTIONS.map((option) => {
                  const selected = (bin.icon ?? 'bin') === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => updateBin(bin.id, {
                        icon: option.value,
                        color: bin.color || GARBAGE_BIN_DEFAULT_COLORS[option.value],
                      })}
                      className={`flex flex-1 flex-col items-center gap-1 rounded-md border px-2 py-1.5 transition-colors ${FOCUS_RING_CLASS} ${
                        selected
                          ? 'border-hs-accent bg-hs-accent/10 text-hs-text-primary'
                          : 'border-hs-border-strong text-hs-text-muted hover:border-hs-accent hover:text-hs-text-body'
                      }`}
                    >
                      <BinGlyph icon={option.value} color={selected ? binColor(bin) : 'currentColor'} size={18} />
                      <span className="text-[10px] leading-none">{option.label}</span>
                    </button>
                  );
                })}
              </div>
            </LabeledField>

            <ColorPicker
              label={t('configSections.garbage-day.iconColor')}
              value={binColor(bin)}
              onChange={(v) => updateBin(bin.id, { color: v })}
            />
          </div>
        );
      })}

      {!atMax && (
        <button
          type="button"
          onClick={addBin}
          className={`inline-flex items-center gap-1 self-start rounded px-1.5 py-1 text-xs font-medium text-hs-accent hover:text-hs-accent-hover transition-colors ${FOCUS_RING_CLASS}`}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {t('configSections.garbage-day.addBin')}
        </button>
      )}
      <FieldHint tone={atMax ? 'warning' : undefined} data-testid="garbage-day-max-bins">
        {atMax
          ? t('configSections.garbage-day.maxBinsReached', { max: MAX_GARBAGE_BINS })
          : t('configSections.garbage-day.maxBins', { max: MAX_GARBAGE_BINS })}
      </FieldHint>

      <Toggle
        label={t('configSections.garbage-day.hideWhenNotDue')}
        checked={c.hideWhenNotDue ?? false}
        onChange={(v) => set({ hideWhenNotDue: v })}
        description={t('configSections.garbage-day.hideWhenNotDueHelp')}
      />

      <LabeledSelect
        label={t('configSections.garbage-day.highlightWhen')}
        value={c.highlightMode ?? 'day-before'}
        onChange={(v) => set({ highlightMode: v as GarbageDayConfig['highlightMode'] })}
        options={HIGHLIGHT_OPTIONS}
      />
    </>
  );
}
