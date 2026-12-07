import {
  START_SLOW_MS,
  START_SLOW_TOR_MS,
  startStalled,
} from '../src/lib/startStall';

const base = {
  status: 'STARTING',
  networkHeight: 0,
  online: true,
  since: 0,
  tor: false,
};

test('says nothing during the first minute', () => {
  expect(startStalled(base, START_SLOW_MS - 1)).toBe(false);
});

test('a start with no answer after a minute is stalled', () => {
  expect(startStalled(base, START_SLOW_MS)).toBe(true);
});

test('over Tor it waits longer', () => {
  const tor = { ...base, tor: true };
  expect(startStalled(tor, START_SLOW_MS)).toBe(false);
  expect(startStalled(tor, START_SLOW_TOR_MS)).toBe(true);
});

test('not when the server has answered or the wallet is past starting', () => {
  expect(
    startStalled({ ...base, networkHeight: 3_551_000 }, 10 * START_SLOW_MS),
  ).toBe(false);
  expect(startStalled({ ...base, status: 'SYNCING' }, 10 * START_SLOW_MS)).toBe(
    false,
  );
});

test('not without internet: Home already says that', () => {
  expect(startStalled({ ...base, online: false }, 10 * START_SLOW_MS)).toBe(
    false,
  );
});
