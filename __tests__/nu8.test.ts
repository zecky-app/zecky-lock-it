// NU8 phase 1: the same rules as Lock it Mac's NU8Check tests.
import { decideNu8, nu8Height, voteFrom } from '../src/lib/nu8';

const none = { name: '', height: 0 };
const nu8 = { name: 'NU8', height: 3_800_000 };

test('no upgrade announced, or no answers: nothing changes', () => {
  expect(decideNu8(null, [none, none, none])).toEqual({ kind: 'none' });
  expect(decideNu8(null, [null, null, null])).toEqual({ kind: 'none' });
  // Older servers report the newest active upgrade instead: not NU8, ignored.
  const nu7 = { name: 'NU7', height: 3_543_405 };
  expect(decideNu8(null, [nu7, nu7, nu7])).toEqual({ kind: 'none' });
});

test('two of three agree', () => {
  expect(decideNu8(null, [nu8, nu8, none])).toEqual({
    kind: 'agreed',
    height: 3_800_000,
  });
  expect(decideNu8(null, [nu8, null, nu8])).toEqual({
    kind: 'agreed',
    height: 3_800_000,
  });
  expect(decideNu8(null, [{ name: 'nu8', height: 3_800_000 }, nu8, nu8])).toEqual(
    { kind: 'agreed', height: 3_800_000 },
  );
});

test('one lying server is ignored', () => {
  const liar = { name: 'NU8', height: 3_600_000 };
  expect(decideNu8(null, [liar, none, none])).toEqual({ kind: 'none' });
  expect(decideNu8(null, [liar, null, null])).toEqual({ kind: 'none' });
});

test('servers that disagree change nothing', () => {
  const a = { name: 'NU8', height: 3_800_000 };
  const b = { name: 'NU8', height: 3_810_000 };
  const c = { name: 'NU8', height: 3_820_000 };
  expect(decideNu8(null, [a, b, null])).toEqual({ kind: 'disagree' });
  expect(decideNu8(null, [a, b, c])).toEqual({ kind: 'disagree' });
  expect(decideNu8(null, [a, a, b])).toEqual({ kind: 'agreed', height: 3_800_000 });
});

test('only NU8, only after NU7', () => {
  expect(nu8Height({ name: 'NU9', height: 3_800_000 })).toBeNull();
  expect(nu8Height({ name: 'NU8', height: 3_543_405 })).toBeNull();
  expect(nu8Height({ name: 'NU8', height: 1_000 })).toBeNull();
  expect(nu8Height({ name: 'NU8', height: 3_543_406 })).toBe(3_543_406);
});

test("the owner's node decides alone", () => {
  expect(decideNu8(nu8, [none, none, none])).toEqual({
    kind: 'agreed',
    height: 3_800_000,
  });
  expect(decideNu8(none, [nu8, nu8, nu8])).toEqual({ kind: 'none' });
});

test('an answer about another network is no vote', () => {
  expect(voteFrom({ chainName: 'test', upgradeName: 'NU8', upgradeHeight: 5 })).toBeNull();
  expect(
    voteFrom({ chainName: 'main', upgradeName: 'NU8', upgradeHeight: 3_800_000 }),
  ).toEqual(nu8);
});
