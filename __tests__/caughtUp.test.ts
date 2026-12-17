// Send only when up to date (Lock it Mac 759b7cf, found 21 Nov 2026): a
// payment priced while the wallet was behind expired before it was sent.
import {
  CAUGHT_UP_BLOCKS,
  caughtUpProblem,
  caughtUpUnknown,
  upgradeAhead,
} from '../src/lib/caughtUp';
import { release, ReleaseDeps } from '../src/wallet/release';

test('within 3 blocks of the network counts as up to date', () => {
  expect(CAUGHT_UP_BLOCKS).toBe(3);
  expect(caughtUpProblem(3_600_000, 3_600_000, 'send')).toBeNull();
  expect(caughtUpProblem(3_600_000, 3_599_997, 'send')).toBeNull();
  expect(caughtUpProblem(3_600_000, 3_600_002, 'send')).toBeNull();
});

test('further behind: nothing is priced, with where it stands', () => {
  expect(caughtUpProblem(3_600_000, 3_599_000, 'send')).toBe(
    'Lock it is still catching up (block 3,599,000 of 3,600,000). You can send once it says Up to date. Nothing was sent.',
  );
  expect(caughtUpProblem(3_600_000, 3_599_996, 'lockIn')).toContain(
    'Nothing was locked in.',
  );
});

test('unknown heights never count as up to date', () => {
  expect(caughtUpProblem(0, 3_600_000, 'send')).toMatch(/still catching up/);
  expect(caughtUpProblem(3_600_000, 0, 'send')).toMatch(/still catching up/);
  expect(caughtUpUnknown('send')).toContain('Nothing was sent.');
});

test('release refuses before the phrase is read when behind', async () => {
  const calls: string[] = [];
  const d: ReleaseDeps = {
    walletLive: () => true,
    hasGrant: () => true,
    nu7Paused: () => false,
    torBlocks: () => false,
    isOnline: async () => true,
    server: () => ({ host: 'zec.rocks', port: 443 }),
    canReachHomeNode: async () => true,
    hasSecurityKeys: async () => false,
    checkSecurityKey: async () => undefined,
    readSeed: async () => {
      calls.push('seed');
      return 'words';
    },
    caughtUp: async () => caughtUpProblem(3_600_000, 3_599_000, 'send'),
    createTransfer: async () => {
      calls.push('transfer');
      return 'txid';
    },
    recordSent: () => undefined,
    nativeMessage: e => String(e),
  };
  await expect(release('p', d)).rejects.toThrow(/block 3,599,000 of 3,600,000/);
  expect(calls).toEqual([]);
});

test('after NU8 without an update, sending and locking in wait, calmly', () => {
  expect(upgradeAhead('send')).toBe(
    'The Zcash network upgrades to NU8. Sending waits for a Zecky update. Your Zcash is safe and receiving keeps working. Nothing was sent.',
  );
  expect(upgradeAhead('send', 3_800_000)).toBe(
    'The Zcash network upgrades to NU8 at block 3,800,000. Sending waits for a Zecky update. Your Zcash is safe and receiving keeps working. Nothing was sent.',
  );
  expect(upgradeAhead('lockIn')).toContain('Nothing was locked in.');
});
