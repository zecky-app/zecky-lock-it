import {
  lockSyncTiming,
  syncTimingUnlocked,
  tapVersion,
} from '../src/lib/syncTimingUnlock';

beforeEach(() => lockSyncTiming());

test('five taps within 3 seconds show the sync timing', () => {
  for (let i = 0; i < 4; i++) expect(tapVersion(1000 + i * 100)).toBe(false);
  expect(tapVersion(1500)).toBe(true);
  expect(syncTimingUnlocked()).toBe(true);
});

test('slow taps do not', () => {
  for (let i = 0; i < 5; i++) tapVersion(i * 2000);
  expect(syncTimingUnlocked()).toBe(false);
});
