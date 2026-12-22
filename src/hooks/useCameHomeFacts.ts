'use client';

import { useMemo, useSyncExternalStore } from 'react';
import { sharedStateStore } from '@/lib/shared-state-store';
import { cameHomeFactsFromState, NO_CAME_HOME, type CameHomeFacts } from '@/lib/meal-board';

const EMPTY_SNAPSHOT: ReadonlyMap<string, { value: string }> = new Map();

/**
 * What came home facts, from the shared-state bus: every plugin publishing a
 * key ending in `meal-came-home` (`CAME_HOME_STATE_SUFFIX` in `meal-board.ts`).
 * Re-renders when a plugin publishes or clears one.
 */
export function useCameHomeFacts(): CameHomeFacts {
  const snapshot = useSyncExternalStore(
    sharedStateStore.subscribe,
    sharedStateStore.snapshot,
    () => EMPTY_SNAPSHOT,
  );
  return useMemo(
    () => (snapshot.size === 0 ? NO_CAME_HOME : cameHomeFactsFromState(snapshot)),
    [snapshot],
  );
}
