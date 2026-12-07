// Tester bug, 22 Nov: what can guard the phrase, asked without a prompt.
let mockPasscode = true;
let mockBiometry: string | null = 'FaceID';
let mockThrow = false;
jest.mock('react-native-keychain', () => ({
  isPasscodeAuthAvailable: async () => {
    if (mockThrow) throw new Error('boom');
    return mockPasscode;
  },
  getSupportedBiometryType: async () => {
    if (mockThrow) throw new Error('boom');
    return mockBiometry;
  },
}));

import { deviceProtection } from '../src/lib/deviceProtection';

beforeEach(() => {
  mockPasscode = true;
  mockBiometry = 'FaceID';
  mockThrow = false;
});

test('passcode and Face ID', async () => {
  expect(await deviceProtection()).toBe('biometry');
});

test('passcode, no Face ID set up (or not allowed for Zecky)', async () => {
  mockBiometry = null;
  expect(await deviceProtection()).toBe('passcode');
});

test('no passcode: nothing can guard the phrase', async () => {
  mockPasscode = false;
  expect(await deviceProtection()).toBe('none');
});

test('a failing check counts as no passcode, so nothing starts unguarded by mistake', async () => {
  mockThrow = true;
  expect(await deviceProtection()).toBe('none');
});
