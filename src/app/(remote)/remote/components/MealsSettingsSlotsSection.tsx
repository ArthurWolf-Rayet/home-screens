'use client';

import type { MealSlotType } from '@/types/config';
import { SLOT_ORDER, SLOT_META, getMealSlotLabelKey } from '@/lib/meal-constants';
import { useTranslate } from '@/i18n';
import { Check } from 'lucide-react';
import { withAlpha } from '@/lib/hex-color';
import { SECTION_HEADING } from './remote-styles';

interface MealsSettingsSlotsSectionProps {
  enabledSlots: MealSlotType[];
  onToggleSlot: (slot: MealSlotType) => void;
  /** The household's own names for its meal times (lunch shown as "Dinner", dinner as "Tea"). */
  slotNames?: Partial<Record<MealSlotType, string>>;
  onSetSlotName?: (slot: MealSlotType, name: string) => void;
}

export default function MealsSettingsSlotsSection({ enabledSlots, onToggleSlot, slotNames, onSetSlotName }: MealsSettingsSlotsSectionProps) {
  const t = useTranslate('remote');
  // Slot labels live in the `modules` namespace under `meal-planner.slots.*`,
  // so we need a second translator to resolve `getMealSlotLabelKey` against
  // the dictionary that already ships those keys.
  const tModules = useTranslate('modules');

  return (
    <section style={{ marginBottom: 24 }}>
      <h4 style={SECTION_HEADING}>
        {t('mealsSettings.slots.heading')}
      </h4>
      <p style={{ fontSize: 12, color: 'var(--hs-text-faint)', margin: '0 0 12px' }}>
        {t('mealsSettings.slots.description')}
      </p>
      {onSetSlotName && (
        <p style={{ fontSize: 12, color: 'var(--hs-text-faint)', margin: '0 0 12px' }}>
          {t('mealsSettings.slots.namesHint')}
        </p>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {SLOT_ORDER.map((slot) => {
          const isEnabled = enabledSlots.includes(slot);
          const meta = SLOT_META[slot];
          const slotLabel = tModules(getMealSlotLabelKey(slot));
          const row = (
            <button
              key={slot}
              type="button"
              onClick={() => onToggleSlot(slot)}
              className="press-scale"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '12px 14px',
                minHeight: 50,
                borderRadius: 10,
                border: isEnabled
                  ? `1px solid ${withAlpha(meta.color, 0.25)}`
                  : '1px solid var(--hs-border)',
                background: isEnabled ? withAlpha(meta.color, 0.07) : 'var(--hs-bg-panel)',
                color: 'inherit',
                cursor: 'pointer',
                textAlign: 'left' as const,
                fontFamily: 'inherit',
              }}
              aria-pressed={isEnabled}
              aria-label={
                isEnabled
                  ? t('mealsSettings.slots.toggleAriaLabelEnabled', { label: slotLabel })
                  : t('mealsSettings.slots.toggleAriaLabelDisabled', { label: slotLabel })
              }
            >
              <div
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 4,
                  border: `2px solid ${isEnabled ? meta.color : 'var(--hs-text-faint)'}`,
                  background: isEnabled ? meta.color : 'transparent',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {isEnabled && <Check size={12} strokeWidth={3} aria-hidden="true" />}
              </div>
              <span style={{ flex: 1, fontSize: 15, fontWeight: 600, color: 'var(--hs-text-primary)' }}>
                {slotLabel}
                {slotNames?.[slot]?.trim() && slotNames[slot]?.trim() !== slotLabel && (
                  <span style={{ marginLeft: 8, fontSize: 12, fontWeight: 500, color: 'var(--hs-text-faint)' }}>
                    {t('mealsSettings.slots.shownAs', { name: slotNames[slot]?.trim() ?? '' })}
                  </span>
                )}
              </span>
            </button>
          );
          return (
            <div key={slot} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {row}
              {isEnabled && onSetSlotName && (
                <input
                  type="text"
                  value={slotNames?.[slot] ?? ''}
                  maxLength={30}
                  onChange={(e) => onSetSlotName(slot, e.target.value)}
                  placeholder={t('mealsSettings.slots.namePlaceholder', { label: slotLabel })}
                  aria-label={t('mealsSettings.slots.nameAriaLabel', { label: slotLabel })}
                  style={{
                    width: '100%', boxSizing: 'border-box', padding: '8px 10px', minHeight: 40, fontSize: 13,
                    borderRadius: 8, border: '1px solid var(--hs-border)', background: 'var(--hs-bg-panel)',
                    color: 'var(--hs-text-primary)', fontFamily: 'inherit',
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
