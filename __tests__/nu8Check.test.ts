// While NU8_PHASE1 is off, nothing is asked at all.
const mockServerInfo = jest.fn();
jest.mock('react-native', () => ({
  NativeModules: { RNZcash: { serverInfo: (...a: unknown[]) => mockServerInfo(...a) } },
  Platform: { OS: 'ios' },
  Settings: { get: () => null, set: () => undefined, watchKeys: () => 0, clearWatch: () => undefined },
}));

import { NU8_PHASE1 } from '../src/config';
import { checkNu8 } from '../src/lib/nu8Check';

test('the switch is off, and then no server is asked', async () => {
  expect(NU8_PHASE1).toBe(false);
  await expect(checkNu8()).resolves.toEqual({ kind: 'none' });
  expect(mockServerInfo).not.toHaveBeenCalled();
});
