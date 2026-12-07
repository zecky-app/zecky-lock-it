// The Sync page counts from where scanning really starts (sync report,
// 24 Nov): a bundled checkpoint can lie well before the wallet birthday.
import { checkedShare, unscannedSegments } from '../src/lib/syncProblems';

test('counting from the real start shows what still holds up sending', () => {
  const overview = {
    scanStart: 3_550_001,
    fullyScanned: 3_560_000,
    maxScanned: 3_640_000,
    toScan: [[3_560_000, 3_600_000, 10]] as [number, number, number][],
  };
  // From the birthday, everything looks checked ...
  expect(checkedShare(overview, 3_639_000, 3_640_000)).toBe(1);
  // ... from the real start, half is still to do.
  const share = checkedShare(overview, 3_550_001, 3_640_000)!;
  expect(share).toBeGreaterThan(0.5);
  expect(share).toBeLessThan(0.6);
  expect(unscannedSegments(overview, 3_550_001, 3_640_000)).toHaveLength(1);
});
