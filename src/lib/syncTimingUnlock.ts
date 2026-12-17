// The Sync page's timing panel: always in debug builds; in other builds after
// five taps on the version in Settings › About. In memory only, so it is gone
// again when Zecky closes. Nothing is stored or sent.

import { useSyncExternalStore } from 'react';

let unlocked = false;
let taps: number[] = [];
const listeners = new Set<() => void>();

/** One tap on the version line; the fifth within 3 seconds unlocks. */
export function tapVersion(now = Date.now()): boolean {
  taps = [...taps.filter(t => now - t < 3000), now];
  if (taps.length >= 5 && !unlocked) {
    unlocked = true;
    taps = [];
    listeners.forEach(l => l());
  }
  return unlocked;
}

export function syncTimingUnlocked(): boolean {
  return unlocked;
}

export function useSyncTimingUnlocked(): boolean {
  return useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => unlocked,
  );
}

/** For tests. */
export function lockSyncTiming(): void {
  unlocked = false;
  taps = [];
}
