import {
  START_SLOW_MS,
  START_SLOW_TOR_MS,
  newFailures,
  stalledMessage,
  stalledStep,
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

describe('naming the step a stalled start fails in', () => {
  test('only failures during this start count', () => {
    expect(
      newFailures(
        { updateSubtreeRoots: 4, scan: 1 },
        { updateSubtreeRoots: 6, scan: 1 },
      ),
    ).toEqual({ updateSubtreeRoots: 2 });
    expect(newFailures({}, {})).toEqual({});
  });

  test('the step with the most failures is named in plain words', () => {
    expect(stalledStep({ updateSubtreeRoots: 4, scan: 1 })).toBe(
      "the chain's tree data",
    );
    expect(stalledStep({ somethingNew: 2 })).toBe('one sync step');
    expect(stalledStep({})).toBeNull();
  });

  test('without a failed step the server is not answering', () => {
    expect(stalledMessage('rockit:9067', null)).toBe(
      'The wallet server (rockit:9067) is not answering. Zecky keeps trying; your Zcash is safe either way.',
    );
    expect(stalledMessage('rockit:9067', "the chain's tree data")).toBe(
      "The wallet server (rockit:9067) answers, but the chain's tree data does not finish. Zecky keeps trying; your Zcash is safe either way.",
    );
  });
});
