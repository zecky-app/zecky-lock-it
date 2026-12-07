// Tester bug, 22 Nov: iOS's raw Keychain text must never reach the screen.
import { plainKeychainError, walletSaveFailed } from '../src/lib/errors';

const RAW = 'The user name or passphrase you entered is not correct.';
const authFailed = Object.assign(new Error(RAW), { code: '-25293' });

test('errSecAuthFailed is shown in plain words', () => {
  expect(plainKeychainError(authFailed)).toBe(
    'iOS did not accept Face ID or the passcode as protection for your recovery phrase.',
  );
});

test('a cancelled Face ID or passcode is plain too', () => {
  expect(plainKeychainError({ code: '-128' })).toMatch(/cancelled/);
  expect(plainKeychainError({ code: -2 })).toMatch(/cancelled/);
});

test('other errors are left to the other rules', () => {
  expect(plainKeychainError(new Error('Network down'))).toBeNull();
  expect(plainKeychainError({ code: 'WALLET_EXISTS' })).toBeNull();
});

test('a failed save says nothing was saved and keeps the words', () => {
  const text = walletSaveFailed(authFailed);
  expect(text).not.toContain(RAW);
  expect(text).toContain('Nothing was saved yet.');
  expect(text).toContain('Your 24 words stay the same');
  expect(text).toContain('Try again');
  expect(walletSaveFailed(authFailed, true)).toContain(
    'Your words are still in the field.',
  );
});

test('an unknown iOS status keeps only its number, never the iOS text', () => {
  const odd = Object.assign(new Error('Some raw iOS sentence.'), {
    code: '-99999',
  });
  const text = walletSaveFailed(odd);
  expect(text).toContain('(code -99999)');
  expect(text).not.toContain('Some raw iOS sentence.');
});

test('the wallet-already-here message stays as Zecky wrote it', () => {
  const exists = Object.assign(new Error('A wallet is already on this iPhone.'), {
    code: 'WALLET_EXISTS',
  });
  expect(walletSaveFailed(exists)).toContain('A wallet is already on this iPhone.');
});
