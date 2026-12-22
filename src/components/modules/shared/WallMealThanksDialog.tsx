'use client';

import type { CSSProperties } from 'react';
import type { FamilyMember } from '@/types/family';
import { X } from 'lucide-react';
import { useTranslate } from '@/i18n';
import { memberInitials } from '@/lib/family-avatar';
import { settingsPlaceText } from '@/lib/settings-route';
import { MemberBadge, MemberGlyph } from './MemberBadge';
import { useMealOverlayTheme } from './MealRecipeContext';
import { useWallOverlayScale } from './useWallOverlayScale';
import { WallOverlay } from './WallOverlay';
import { wallPressProps } from './wallPress';

const HEADER_FONT = "var(--font-dm-serif), 'DM Serif Display', Georgia, serif";
/** A thank dialog nobody touches closes itself, like every sheet over the wall. */
const THANKS_CLOSE_MS = 120_000;

/**
 * The thank dialog over the wall: asks who is thanking the chef, then hands
 * the picked person back to the board so it can mark the meal cooked and add
 * the line to the family's Thanks list. Built on `WallOverlay` like the recipe
 * card and the rating dialog, so it holds rotation, closes itself when nobody
 * touches it and is sized from the window.
 */
export function WallMealThanksDialog({
  mealName,
  members,
  roster,
  busy,
  error,
  onPick,
  onClose,
}: {
  mealName: string;
  members: FamilyMember[];
  roster: 'loading' | 'ready' | 'failed';
  busy: boolean;
  error?: string | null;
  onPick: (member: FamilyMember) => void;
  onClose: () => void;
}) {
  const t = useTranslate('modules');
  const tCore = useTranslate('core');
  const { P, w, h } = useWallOverlayScale();
  const { panelStyle } = useMealOverlayTheme();
  const title = t('meal-planner.board.thanksTitle');
  const words: CSSProperties = { margin: 0, fontSize: P(30), lineHeight: 1.4, color: 'var(--fmp-text-2)' };
  const side = P(48);

  const body = roster === 'loading'
    ? <p role="status" style={words}>{t('meal-planner.board.thanksLoading')}</p>
    : roster === 'failed'
      ? <p role="alert" style={words}>{t('meal-planner.board.thanksFailed')}</p>
      : members.length === 0
        ? <p style={words}>{t('meal-planner.board.thanksNoMembers', { place: settingsPlaceText(tCore, 'family') })}</p>
        : (
          <>
            <div style={{ fontSize: P(24), fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.14em', color: 'var(--fmp-text-3)' }}>
              {t('meal-planner.board.thanksTitle')}
            </div>
            <div
              role="group"
              aria-label={title}
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(auto-fill, minmax(${P(176)}px, 1fr))`,
                gap: P(16),
                marginTop: P(18),
                width: '100%',
              }}
            >
              {members.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  {...wallPressProps}
                  data-testid="meal-thanks-member"
                  disabled={busy}
                  onClick={() => onPick(member)}
                  style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: P(12), minWidth: 0,
                    padding: `${P(20)}px ${P(10)}px`, borderRadius: P(28), font: 'inherit', color: 'var(--fmp-text)',
                    cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.55 : 1,
                    border: `${Math.max(2, P(3))}px solid transparent`,
                    background: 'var(--fmp-surface)',
                  }}
                >
                  <MemberBadge aria-hidden="true" initials={memberInitials(member.name)} color={member.color} size={P(88)} fontSize={P(40)} style={{ overflow: 'hidden' }}>
                    {member.emoji ? <MemberGlyph member={member} size={P(50)} /> : undefined}
                  </MemberBadge>
                  <span style={{ fontSize: P(28), fontWeight: 600, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{member.name}</span>
                </button>
              ))}
            </div>
          </>
        );

  return (
    <WallOverlay label={title} testId="meal-thanks" onClose={onClose} autoCloseMs={THANKS_CLOSE_MS} paused={busy}>
      <div
        className="fmp-root"
        onClick={(e) => e.stopPropagation()}
        style={{
          ...panelStyle,
          position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)',
          width: Math.min(w - P(80), P(900)), maxHeight: h - P(140),
          borderRadius: P(44), boxShadow: '0 30px 80px rgba(0,0,0,0.5)', cursor: 'default',
          display: 'flex', flexDirection: 'column',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: P(28), padding: `${P(44)}px ${side} ${P(28)}px`, flexShrink: 0 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: HEADER_FONT, fontSize: P(58), lineHeight: 1.08, color: 'var(--fmp-text)', textWrap: 'balance' }}>{title}</div>
            <div style={{ fontSize: P(30), color: 'var(--fmp-text-2)', marginTop: P(8) }}>
              {t('meal-planner.board.thanksFor', { meal: mealName })}
            </div>
          </div>
          <button
            type="button"
            {...wallPressProps}
            data-testid="meal-thanks-close"
            aria-label={tCore('actions.close')}
            disabled={busy}
            onClick={onClose}
            style={{
              width: P(92), height: P(92), borderRadius: '50%', border: 0, padding: 0, flexShrink: 0,
              cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.55 : 1,
              background: 'var(--fmp-border-sub)', color: 'var(--fmp-text-2)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <X size={P(42)} aria-hidden="true" />
          </button>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', scrollbarWidth: 'none', touchAction: 'pan-y', padding: `0 ${side} ${P(44)}px`, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          {body}
          {error && (
            <p role="alert" style={{ ...words, marginTop: P(24), textAlign: 'center', color: 'var(--fmp-text)' }}>{error}</p>
          )}
        </div>
      </div>
    </WallOverlay>
  );
}
