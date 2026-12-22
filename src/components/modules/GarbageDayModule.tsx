'use client';

import { useMemo } from 'react';
import { useTZClock } from '@/hooks/useTZClock';
import { useTranslate, useFormattingLocale } from '@/i18n';
import type { TranslateFn } from '@/i18n';
import type { GarbageBin, GarbageDayConfig, ModuleStyle } from '@/types/config';
import ModuleWrapper from './ModuleWrapper';
import { SectionHeader } from './shared/SectionHeader';
import { TEXT_OPACITY, ink } from '@/lib/constants';
import { getLocalizedDayNames } from '@/lib/meal-constants';
import {
  binColor,
  daysUntilNextCollection,
  isBinActive,
  isBinCollectedOn,
  isBinHighlighted,
} from '@/lib/garbage-day';
import BinGlyph from '@/components/garbage-day/BinGlyph';

interface GarbageDayModuleProps {
  config: GarbageDayConfig;
  style: ModuleStyle;
  timezone?: string;
}

function nextCollectionText(
  bin: GarbageBin,
  now: Date,
  dayNames: string[],
  t: TranslateFn,
  tCore: TranslateFn,
): string {
  const days = daysUntilNextCollection(bin, now);
  if (days === null) return '';
  if (days === 0) return tCore('today');
  if (days === 1) return tCore('tomorrow');
  if (days <= 6) return dayNames[(bin.day + 7) % 7];
  // `garbage-day.nextDay` assumes the weekday name can be slotted into
  // a single "Next {day}" template. That holds for English and German
  // (both have grammatically uniform weekday gender), but Romance
  // languages may need per-weekday phrasing — if you add such a locale,
  // reshape `nextDay` into a per-weekday key set rather than reusing
  // the shared template.
  return t('garbage-day.nextDay', { day: dayNames[bin.day] });
}

interface BinRowProps {
  bin: GarbageBin;
  highlightMode: 'day-of' | 'day-before';
  now: Date;
  dayNames: string[];
  t: TranslateFn;
  tCore: TranslateFn;
}

function BinRow({ bin, highlightMode, now, dayNames, t, tCore }: BinRowProps) {
  const active = isBinHighlighted(bin, now, highlightMode);
  const status = active ? (isBinCollectedOn(bin, now) ? tCore('today') : tCore('tomorrow')) : '';
  const nextCollection = active ? '' : nextCollectionText(bin, now, dayNames, t, tCore);
  const frequencyKey = bin.frequency === 'biweekly' ? 'garbage-day.frequency.biweekly' : 'garbage-day.frequency.weekly';
  const frequencyText = t(frequencyKey, { day: dayNames[bin.day] });
  const label = bin.name.trim() || t('garbage-day.defaultBinName');

  return (
    <div
      className="flex items-center gap-3 rounded-lg px-3 py-2.5"
      style={{
        background: active ? ink(0.1) : 'transparent',
        border: active ? `1px solid ${ink(0.15)}` : '1px solid transparent',
      }}
    >
      <span
        className="shrink-0"
        style={{ opacity: active ? TEXT_OPACITY.primary : TEXT_OPACITY.tertiary }}
      >
        <BinGlyph icon={bin.icon} color={binColor(bin)} />
      </span>
      <div className="flex-1 min-w-0">
        <p className="font-medium truncate" style={{ fontSize: '0.95em', opacity: active ? TEXT_OPACITY.primary : TEXT_OPACITY.secondary }}>
          {label}
        </p>
        <p style={{ fontSize: '0.75em', opacity: active ? TEXT_OPACITY.secondary : TEXT_OPACITY.tertiary }}>
          {frequencyText}
        </p>
      </div>
      {active ? (
        <span
          className="px-2 py-0.5 rounded-full font-semibold uppercase tracking-wider shrink-0"
          style={{
            fontSize: '0.6em',
            background: ink(0.15),
            letterSpacing: '0.05em',
          }}
        >
          {status}
        </span>
      ) : nextCollection ? (
        <span className="shrink-0" style={{ fontSize: '0.7em', opacity: TEXT_OPACITY.tertiary }}>
          {nextCollection}
        </span>
      ) : null}
    </div>
  );
}

export default function GarbageDayModule({ config, style, timezone }: GarbageDayModuleProps) {
  const now = useTZClock(timezone, 60_000);
  const t = useTranslate('modules');
  const tCore = useTranslate('core');
  const formattingLocale = useFormattingLocale();
  const dayNames = useMemo(() => getLocalizedDayNames(formattingLocale, 'full'), [formattingLocale]);

  const highlightMode = config.highlightMode ?? 'day-before';
  const bins = (config.bins ?? []).filter(isBinActive);
  // Bins due right now lead the card; the rest follow in their configured order.
  const rows = useMemo(
    () =>
      bins
        .map((bin) => ({ bin, due: isBinHighlighted(bin, now, highlightMode) }))
        .sort((a, b) => Number(b.due) - Number(a.due))
        .map(({ bin }) => bin),
    [bins, highlightMode, now],
  );

  return (
    <ModuleWrapper style={style}>
      <div className="flex flex-col h-full">
        {config.showTitle !== false && (
          <SectionHeader className="mb-2">{t('garbage-day.header')}</SectionHeader>
        )}

        {rows.length > 0 ? (
          <div className="flex flex-col gap-1 flex-1 justify-center">
            {rows.map((bin) => (
              <BinRow
                key={bin.id}
                bin={bin}
                highlightMode={highlightMode}
                now={now}
                dayNames={dayNames}
                t={t}
                tCore={tCore}
              />
            ))}
          </div>
        ) : (
          <p className="text-center flex-1 flex items-center justify-center" style={{ fontSize: '0.85em', opacity: TEXT_OPACITY.tertiary }}>
            {t('garbage-day.emptyState')}
          </p>
        )}
      </div>
    </ModuleWrapper>
  );
}
