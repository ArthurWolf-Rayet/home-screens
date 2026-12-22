'use client';

import type { FamilyMember } from '@/types/family';
import { useTranslate } from '@/i18n';
import { settingsPlaceText } from '@/lib/settings-route';
import BottomSheet from './BottomSheet';
import PersonChip from './PersonChip';

const NOTE = { fontSize: 14, lineHeight: 1.45, color: 'var(--hs-text-muted)', margin: 0 } as const;

/**
 * The phone's "who is thanking the chef?" sheet. Tapping a person sends the
 * thank for the meal on the board and closes the sheet; a failed send leaves
 * it open with the same people to try again.
 */
export default function MealsThanksSheet({
  mealName,
  members,
  roster,
  busy,
  busyMemberId,
  onPick,
  onClose,
}: {
  mealName: string;
  members: FamilyMember[];
  roster: 'loading' | 'ready' | 'failed';
  busy: boolean;
  busyMemberId: string | null;
  onPick: (member: FamilyMember) => void;
  onClose: () => void;
}) {
  const t = useTranslate('modules');
  const tCore = useTranslate('core');
  const tBoard = (key: string, vars?: Record<string, string | number>) => t(`meal-planner.board.${key}`, vars);
  const title = tBoard('thanksTitle');

  return (
    <BottomSheet title={title} onClose={onClose} testId="meals-thanks-sheet">
      <p style={{ ...NOTE, marginTop: 0 }}>{tBoard('thanksFor', { meal: mealName })}</p>
      {roster === 'loading' ? (
        <p role="status" style={{ ...NOTE, marginTop: 14 }}>{tBoard('thanksLoading')}</p>
      ) : roster === 'failed' ? (
        <p role="alert" style={{ ...NOTE, marginTop: 14 }}>{tBoard('thanksFailed')}</p>
      ) : members.length === 0 ? (
        <p style={{ ...NOTE, marginTop: 14 }}>{tBoard('thanksNoMembers', { place: settingsPlaceText(tCore, 'family') })}</p>
      ) : (
        <div role="group" aria-label={title} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
          {members.map((member) => (
            <PersonChip
              key={member.id}
              data-testid="meals-thanks-member"
              member={member}
              selected={busyMemberId === member.id}
              disabled={busy}
              style={busy ? { opacity: 0.55, cursor: 'default' } : undefined}
              onClick={() => onPick(member)}
            />
          ))}
        </div>
      )}
    </BottomSheet>
  );
}
