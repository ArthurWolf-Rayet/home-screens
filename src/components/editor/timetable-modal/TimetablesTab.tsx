'use client';

/**
 * One person's week: who it belongs to on the left, their school and class
 * along the top, and the grid they paint under it.
 *
 * The people come from Family and are never edited here. A name, a colour or a
 * picture belongs to the person across chores, calendars and the wall, so this
 * window only ever says which of them has a timetable.
 */

import Link from 'next/link';
import { Plus, Table, Trash2 } from 'lucide-react';
import { useConfirmStore } from '@/stores/confirm-store';
import LabeledField from '@/components/ui/LabeledField';
import LabeledSelect from '@/components/ui/LabeledSelect';
import SegmentedControl from '@/components/ui/SegmentedControl';
import Toggle from '@/components/ui/Toggle';
import { MODAL_INPUT_CLASS } from '@/components/ui/input-classes';
import { useTranslate } from '@/i18n';
import { settingsPath } from '@/lib/settings-route';
import { groupMembers } from '@/lib/family-groups';
import type { FamilyGroup, FamilyMember } from '@/types/family';
import { TIMETABLE_LIMITS, type DayKey, type Timetable, type TimetableData, type WeekLetter } from '@/types/timetables';
import MemberDot from './MemberDot';
import PaintGrid from './PaintGrid';
import SourcePanel from './SourcePanel';
import SubjectPalette from './SubjectPalette';
import {
  findSchool,
  findTimetable,
  type SheetCheckOutcome,
  usedSubjectIds,
  withCellDetails,
  withPaintedCell,
  withSubjectDetails,
  withTimetable,
  withoutTimetable,
  type TimetableBrush,
} from './use-timetable-draft';
import FieldHint from '@/components/ui/FieldHint';
import { buildDeleteConfirm } from '@/lib/delete-confirmations';

/** A value no saved id can collide with, for splitting a sentence around a link. */
const MARKER = '\u0000';

interface TimetablesTabProps {
  data: TimetableData;
  members: readonly FamilyMember[];
  groups: readonly FamilyGroup[];
  /** The family group whose own week is open, or null when a person is. */
  selectedGroupId: string | null;
  /** The person on screen, or null when a group is open. */
  selectedMemberId: string | null;
  onSelectGroup: (groupId: string) => void;
  onSelectMember: (memberId: string) => void;
  /** Start a week for somebody who has none, or send them to add a school. */
  onAddTimetable: (memberId: string) => void;
  /** Start a group's own week, which is separate from every member's week. */
  onAddGroupTimetable: (groupId: string) => void;
  /** Add a school for this person, who is waiting on one. */
  onAddSchool: (memberId: string) => void;
  /** Add a school for the whole selected group. */
  onAddSchoolForGroup: (groupId: string) => void;
  brush: TimetableBrush;
  onBrush: (brush: TimetableBrush) => void;
  onAddSubject: (code: string) => void;
  showing: WeekLetter;
  onShowing: (letter: WeekLetter) => void;
  onWeeksAB: (on: boolean) => void;
  /** Open the import screen, for a week that wants putting back on its sheet. */
  onImportAgain: () => void;
  /**
   * Save pending edits, check this person's sheet and reload its result.
   */
  onCheck: (memberId: string) => Promise<SheetCheckOutcome>;
  update: (change: (data: TimetableData) => TimetableData) => void;
}

export default function TimetablesTab({
  data,
  members,
  groups,
  selectedGroupId,
  selectedMemberId,
  onSelectGroup,
  onSelectMember,
  onAddTimetable,
  onAddGroupTimetable,
  onAddSchool,
  onAddSchoolForGroup,
  brush,
  onBrush,
  onAddSubject,
  showing,
  onShowing,
  onWeeksAB,
  onImportAgain,
  onCheck,
  update,
}: TimetablesTabProps) {
  const t = useTranslate('editor');
  const tCore = useTranslate('core');
  const tModules = useTranslate('modules');

  const selectedGroup = groups.find((group) => group.id === selectedGroupId) ?? null;
  const groupPeople = selectedGroup ? groupMembers(selectedGroup, members) : [];

  const withTimetables = members.filter((member) => findTimetable(data, member.id));
  const without = members.filter((member) => !findTimetable(data, member.id));
  const selected = selectedGroup ? null : (members.find((member) => member.id === selectedMemberId) ?? withTimetables[0]);
  const targetOwnerId = selectedGroup ? selectedGroup.id : selected?.id ?? null;
  const timetable = findTimetable(data, targetOwnerId);
  const school = findSchool(data, timetable?.schoolId);
  const letter: WeekLetter = timetable?.weeks.B ? showing : 'A';
  /** What to call the owner of the open week in buttons and questions. */
  const ownerName = selectedGroup ? selectedGroup.name : selected?.name ?? '';

  // The rail footer is one sentence with a link inside it. The sentence is
  // split around a marker no translation can contain, rather than kept as two
  // halves that only sit either side of a link in English word order.
  const [footerBefore, footerAfter] = t('timetableModal.rail.footer', { link: MARKER }).split(MARKER);

  // One edit, to the one open week: a person's week or a group's own week.
  const change = (patch: (timetable: Timetable) => Timetable) => {
    if (!targetOwnerId) return;
    update((current) => withTimetable(current, targetOwnerId, patch));
  };

  const usedIds = usedSubjectIds(timetable);

  /**
   * Take this person's week away.
   *
   * Adding one used to be a one-way door: somebody picked by mistake, or a child
   * who has left school, stayed on the list for good, and the only way out was
   * removing them from the family, which takes their chores and their calendar
   * with them. The person is untouched here; only their week goes.
   */
  const removeTimetable = async () => {
    if (!targetOwnerId) return;
    const ok = await useConfirmStore.getState().confirm(buildDeleteConfirm({
      verb: 'delete',
      question: t('timetableModal.removeTimetable.title'),
      consequence: t('timetableModal.removeTimetable.message', { name: ownerName }),
      confirmLabel: t('timetableModal.removeTimetable.confirmLabel'),
    }, tCore));
    if (!ok) return;
    const removed = targetOwnerId;
    update((current) => withoutTimetable(current, removed));
    const nextGroup = groups.find((group) => group.id !== removed && findTimetable(data, group.id));
    if (nextGroup) {
      onSelectGroup(nextGroup.id);
      return;
    }
    const next = withTimetables.find((member) => member.id !== removed);
    if (next) onSelectMember(next.id);
  };

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex w-[236px] shrink-0 flex-col border-r border-hs-border bg-hs-card/40">
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {groups.length > 0 && (
            <>
              <p className="px-1 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-hs-text-faint">
                {tCore('family.groups.title')}
              </p>
              {groups.map((group) => {
                const people = groupMembers(group, members);
                const names = people.map((member) => member.name).join(', ');
                const own = findTimetable(data, group.id);
                const ownSchool = findSchool(data, own?.schoolId);
                const dots = (
                  <span className="flex shrink-0 -space-x-1.5">
                    {people.slice(0, 2).map((member) => (
                      <MemberDot key={member.id} member={member} size={28} />
                    ))}
                  </span>
                );
                if (!own) {
                  return (
                    <button
                      key={group.id}
                      type="button"
                      onClick={() => onAddGroupTimetable(group.id)}
                      className="flex w-full items-center gap-2 rounded-lg border border-transparent px-2 py-1.5 text-left transition-colors hover:bg-hs-hover"
                    >
                      {dots}
                      <span className="min-w-0 flex-1">
                        <span title={group.name} className="block truncate text-[13px] font-semibold text-hs-text-body">
                          {group.name}
                        </span>
                        <span className="block truncate text-[11px] text-hs-text-faint">{t('timetableModal.rail.none')}</span>
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[11px] text-hs-accent">
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        {tCore('actions.add')}
                      </span>
                    </button>
                  );
                }
                const subtitle = [own.className, ownSchool?.name].filter(Boolean).join(' · ');
                return (
                  <button
                    key={group.id}
                    type="button"
                    aria-pressed={selectedGroupId === group.id}
                    onClick={() => onSelectGroup(group.id)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${
                      selectedGroupId === group.id ? 'border border-hs-border-strong bg-hs-panel' : 'border border-transparent hover:bg-hs-hover'
                    }`}
                  >
                    {dots}
                    <span className="min-w-0 flex-1">
                      <span title={group.name} className="block truncate text-[13px] font-semibold text-hs-text-primary">
                        {group.name}
                      </span>
                      <span className="block truncate text-[11px] text-hs-text-muted">
                        {subtitle || names || tCore('family.groups.noMembers')}
                      </span>
                    </span>
                  </button>
                );
              })}
            </>
          )}

          {withTimetables.length > 0 && (
            <p className="px-1 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-hs-text-faint">
              {t('timetableModal.rail.withTimetable')}
            </p>
          )}
          {withTimetables.map((member) => {
            const own = findTimetable(data, member.id);
            const ownSchool = findSchool(data, own?.schoolId);
            const subtitle = [own?.className, ownSchool?.name].filter(Boolean).join(' · ');
            return (
              <button
                key={member.id}
                type="button"
                aria-pressed={!selectedGroup && selected?.id === member.id}
                onClick={() => onSelectMember(member.id)}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${
                  !selectedGroup && selected?.id === member.id ? 'border border-hs-border-strong bg-hs-panel' : 'border border-transparent hover:bg-hs-hover'
                }`}
              >
                <MemberDot member={member} size={28} />
                <span className="min-w-0 flex-1">
                  <span title={member.name} className="block truncate text-[13px] font-semibold text-hs-text-primary">
                    {member.name}
                  </span>
                  {subtitle && <span className="block truncate text-[11px] text-hs-text-muted">{subtitle}</span>}
                </span>
              </button>
            );
          })}

          {without.length > 0 && (
            <p className="px-1 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wider text-hs-text-faint">
              {t('timetableModal.rail.without')}
            </p>
          )}
          {without.map((member) => (
            <button
              key={member.id}
              type="button"
              onClick={() => onAddTimetable(member.id)}
              className="flex w-full items-center gap-2 rounded-lg border border-transparent px-2 py-1.5 text-left transition-colors hover:bg-hs-hover"
            >
              <MemberDot member={member} size={28} />
              <span className="min-w-0 flex-1">
                <span title={member.name} className="block truncate text-[13px] text-hs-text-body">
                  {member.name}
                </span>
                <span className="block truncate text-[11px] text-hs-text-faint">{t('timetableModal.rail.none')}</span>
              </span>
              <span className="inline-flex items-center gap-0.5 text-[11px] text-hs-accent">
                <Plus className="h-3 w-3" aria-hidden="true" />
                {tCore('actions.add')}
              </span>
            </button>
          ))}
        </div>

        <FieldHint className="border-t border-hs-border px-3 py-2">
          {footerBefore}
          <Link
            href={settingsPath({ kind: 'defaults', page: 'family' })}
            className="text-hs-accent hover:underline"
          >
            {t('timetableModal.rail.footerLink')}
          </Link>
          {footerAfter}
        </FieldHint>
      </div>

      {timetable && school ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex flex-wrap items-end gap-3 border-b border-hs-border px-4 py-2.5">
            <div className="flex items-center gap-2">
              {selectedGroup ? (
                <>
                  <span className="flex shrink-0 -space-x-2">
                    {groupPeople.slice(0, 3).map((member) => (
                      <MemberDot key={member.id} member={member} size={40} />
                    ))}
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-hs-text-primary">{selectedGroup.name}</span>
                    <span className="block text-[11px] text-hs-text-faint">{t('timetableModal.group.subtitle')}</span>
                  </span>
                </>
              ) : selected ? (
                <>
                  <MemberDot member={selected} size={40} />
                  <span>
                    <span className="block text-sm font-semibold text-hs-text-primary">{selected.name}</span>
                    <span className="block text-[11px] text-hs-text-faint">{t('timetableModal.fromFamily')}</span>
                  </span>
                </>
              ) : null}
            </div>

            {/*
              Only schools in the list of schools. "Add school..." used to be
              the last option, which made an action look like a value and
              answered the question "which school?" with a jump to another tab.
              It is a button beside the box now, and it says who it is for.
            */}
            <LabeledSelect
              label={t('timetableModal.school')}
              value={timetable.schoolId}
              onChange={(value) => change((current) => ({ ...current, schoolId: value }))}
              options={data.schools.map((option) => ({ value: option.id, label: option.name }))}
              className={MODAL_INPUT_CLASS}
              fieldClassName="w-[196px]"
            />
            <button
              type="button"
              onClick={() => (selectedGroup ? onAddSchoolForGroup(selectedGroup.id) : selected && onAddSchool(selected.id))}
              className="mb-1 inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[11px] text-hs-accent transition-colors hover:underline"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              {t('timetableModal.addSchoolLink')}
            </button>

            {/*
              Capped like every other box in the window. Uncapped, one long
              paste sat 60 characters over what the store takes and refused
              every save until it was found: subjects, schools and every other
              person's week with it.
            */}
            <LabeledField label={t('timetableModal.class')} className="w-[72px]">
              <input
                type="text"
                value={timetable.className ?? ''}
                maxLength={TIMETABLE_LIMITS.maxNameLength}
                onChange={(event) => change((current) => ({ ...current, className: event.target.value }))}
                className={MODAL_INPUT_CLASS}
              />
            </LabeledField>

            <LabeledField label={t('timetableModal.weeks')} as="div" className="w-[188px]">
              <SegmentedControl
                label={t('timetableModal.weeks')}
                value={timetable.weeks.B ? 'ab' : 'same'}
                onChange={(value) => onWeeksAB(value === 'ab')}
                options={[
                  { value: 'same', label: t('timetableModal.weeksSame') },
                  { value: 'ab', label: t('timetableModal.weeksAB') },
                ]}
              />
            </LabeledField>

            {timetable.weeks.B && (
              <LabeledField label={t('timetableModal.showing')} as="div" className="w-[148px]">
                <SegmentedControl
                  label={t('timetableModal.showing')}
                  value={letter}
                  onChange={onShowing}
                  options={[
                    { value: 'A' as WeekLetter, label: tModules('timetable.weekLetter', { letter: 'A' }) },
                    { value: 'B' as WeekLetter, label: tModules('timetable.weekLetter', { letter: 'B' }) },
                  ]}
                />
              </LabeledField>
            )}

            {/* Only for a week that came from a spreadsheet: everybody else
                typed theirs, and has nothing to go back to. */}
            {timetable.source && targetOwnerId && (
              <SourcePanel
                memberId={targetOwnerId}
                source={timetable.source}
                onImportAgain={onImportAgain}
                onCheck={onCheck}
                update={update}
              />
            )}

            {/*
              No `ml-auto` on this pair. Pushed to the far right of a row that
              wraps, it was thrown onto a line of its own below everything
              else, where a bin sitting under the next row read as belonging to
              it. Flowing with the rest of the row, it wraps as a continuation
              of the controls it belongs to.
            */}
            <div className="flex items-center gap-3">
              <Toggle
                label={t('timetableModal.showIcons')}
                checked={!!timetable.icons}
                onChange={(value) => change((current) => ({ ...current, icons: value }))}
              />
              <>
                <span aria-hidden="true" className="h-5 w-px bg-hs-border" />
                {/*
                  It says what it does. The only way to take a week away was a
                  bare bin with no words at all, one gap away from a display
                  toggle, so the household had to hover an icon to find out
                  whether it was the thing that throws their typing away.
                */}
                <button
                  type="button"
                  onClick={() => void removeTimetable()}
                  className="flex items-center gap-1.5 rounded px-1.5 py-1 text-xs text-hs-text-muted transition-colors hover:bg-hs-card hover:text-hs-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('timetableModal.removeTimetable.action', { name: ownerName })}
                </button>
              </>
            </div>
          </div>

          <PaintGrid
            school={school}
            week={letter === 'A' ? timetable.weeks.A : (timetable.weeks.B ?? {})}
            otherWeek={timetable.weeks.B ? (letter === 'A' ? timetable.weeks.B : timetable.weeks.A) : undefined}
            otherLetter={letter === 'A' ? 'B' : 'A'}
            subjects={data.subjects}
            showIcons={timetable.icons}
            onPaint={(day: DayKey, period: number) => {
              if (!targetOwnerId) return;
              update((current) => withPaintedCell(current, targetOwnerId, letter, day, period, brush));
            }}
            details={{
              onCell: (day, period, patch) => {
                if (!targetOwnerId) return;
                update((current) => withCellDetails(current, targetOwnerId, letter, day, period, patch));
              },
              // Both weeks: a school teaches chemistry in the chemistry lab, and
              // a fixed room does not alternate.
              onSubject: (subjectId, patch) => {
                if (!targetOwnerId) return;
                update((current) => withSubjectDetails(current, targetOwnerId, subjectId, patch));
              },
            }}
          />

          <SubjectPalette
            subjects={data.subjects}
            usedIds={usedIds}
            brush={brush}
            onBrush={onBrush}
            onAddSubject={onAddSubject}
            showIcons={timetable.icons}
          />
        </div>
      ) : (
        /*
          The first thing anybody ever sees in this window. It used to be 900 by
          1050 pixels of nothing, under a footer telling them to pick a subject
          and drag across a week that was not on screen.
        */
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 text-center">
          <Table size={38} strokeWidth={1.5} className="text-hs-text-faint opacity-40" aria-hidden="true" />
          {selectedGroup && !timetable ? (
            <>
              <p className="mt-3 text-sm text-hs-text-body">{selectedGroup.name}</p>
              <button
                type="button"
                onClick={() => onAddGroupTimetable(selectedGroup.id)}
                className="mt-3 inline-flex items-center gap-1 rounded-md bg-hs-accent px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-hs-accent-hover"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {t('configSections.timetable.addFor', { name: selectedGroup.name })}
              </button>
            </>
          ) : data.timetables.length === 0 ? (
            <>
              <p className="mt-3 text-sm text-hs-text-body">{t('timetableModal.empty.timetablesTitle')}</p>
              <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-hs-text-faint">
                {t('timetableModal.empty.timetablesBody')}
              </p>
            </>
          ) : (
            <p className="mt-3 text-sm text-hs-text-body">{t('timetableModal.empty.timetablesPick')}</p>
          )}
        </div>
      )}
    </div>
  );
}
