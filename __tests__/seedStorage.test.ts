// Audit C-01, C-02, C-03, C-07, C-08: how the phrase item is written, read
// and replaced. A fake Keychain that behaves like react-native-keychain 10:
// setGenericPassword deletes the service's item before adding the new one,
// a guarded read can be cancelled (rejects), hasGenericPassword never
// prompts.
type Item = {
  username: string;
  password: string;
  guarded: boolean;
  rule?: string;
};
let mockStore: Record<string, Item> = {};
let mockPasscode = true;
// Face ID set up and allowed for Zecky (false: passcode only).
let mockBiometry = true;
let mockCancelGuardedRead = false;
let mockFailAddFor: string | null = null;
jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WhenUnlockedThisDeviceOnly',
    WHEN_PASSCODE_SET_THIS_DEVICE_ONLY: 'WhenPasscodeSetThisDeviceOnly',
  },
  ACCESS_CONTROL: {
    BIOMETRY_ANY_OR_DEVICE_PASSCODE: 'Biometry',
    DEVICE_PASSCODE: 'Passcode',
  },
  isPasscodeAuthAvailable: async () => mockPasscode,
  getSupportedBiometryType: async () =>
    mockPasscode && mockBiometry ? 'FaceID' : null,
  hasGenericPassword: async (o: { service: string }) => o.service in mockStore,
  setGenericPassword: async (
    username: string,
    password: string,
    o: { service: string; accessControl?: string },
  ) => {
    delete mockStore[o.service];
    if (mockFailAddFor === o.service) throw new Error('errSecParam');
    // What iOS does (tester bug 22 Nov): a rule naming Face ID cannot be
    // added while no Face ID is set up, "or passcode" or not.
    if (o.accessControl === 'Biometry' && !mockBiometry) {
      throw Object.assign(
        new Error('The user name or passphrase you entered is not correct.'),
        { code: '-25293' },
      );
    }
    mockStore[o.service] = {
      username,
      password,
      guarded: o.accessControl != null,
      rule: o.accessControl,
    };
    return { service: o.service };
  },
  getGenericPassword: async (o: {
    service: string;
    authenticationPrompt?: unknown;
  }) => {
    const item = mockStore[o.service];
    if (item == null) return false;
    if (item.guarded && mockCancelGuardedRead) {
      throw new Error('User canceled the operation.');
    }
    return { username: item.username, password: item.password };
  },
  resetGenericPassword: async (o: { service: string }) => {
    const had = o.service in mockStore;
    delete mockStore[o.service];
    return had;
  },
}));
jest.mock('../src/wallet/nativeRandom', () => ({
  osRandomBytes: () => new Uint8Array(0),
}));

import {
  guardIfPossible,
  migrateOldWallet,
  readSeed,
  saveWallet,
  seedPresent,
  SeedMissingError,
  WalletExistsError,
} from '../src/wallet/seed';

const SEED = 'app.zecky.lockit.seedguarded';
const WALLET = 'app.zecky.lockit.wallet';
const OLD = 'app.zecky.lockit.seed';
const words = 'twelve words of test phrase';

beforeEach(() => {
  mockStore = {};
  mockPasscode = true;
  mockBiometry = true;
  mockCancelGuardedRead = false;
  mockFailAddFor = null;
});

test('creating or restoring refuses while a wallet is on the phone (C-02)', async () => {
  await saveWallet({ mnemonic: words, birthdayHeight: 1 }, 'uview1a');
  await expect(
    saveWallet({ mnemonic: 'other words', birthdayHeight: 2 }, 'uview1b'),
  ).rejects.toBeInstanceOf(WalletExistsError);
  expect(mockStore[SEED].password).toBe(words);
  // The old unguarded item alone also counts as a wallet.
  mockStore = { [OLD]: { username: '1', password: words, guarded: false } };
  await expect(
    saveWallet({ mnemonic: 'other words', birthdayHeight: 2 }, 'uview1b'),
  ).rejects.toBeInstanceOf(WalletExistsError);
});

test('a phrase without a wallet item is not left behind', async () => {
  mockFailAddFor = WALLET;
  await expect(
    saveWallet({ mnemonic: words, birthdayHeight: 1 }, 'uview1a'),
  ).rejects.toThrow();
  expect(mockStore[SEED]).toBeUndefined();
});

test('readSeed never falls back to the old item while the guarded one exists (C-07)', async () => {
  await saveWallet({ mnemonic: words, birthdayHeight: 1 }, 'uview1a');
  mockStore[OLD] = { username: '1', password: 'stale words', guarded: false };
  mockCancelGuardedRead = true;
  await expect(readSeed('test')).rejects.toThrow(/cancel/i);
  mockCancelGuardedRead = false;
  expect(await readSeed('test')).toBe(words);
});

test('a missing phrase is reported as missing, not as cancelled (C-01)', async () => {
  await saveWallet({ mnemonic: words, birthdayHeight: 1 }, 'uview1a');
  // iOS removed the guarded item when the passcode was turned off.
  delete mockStore[SEED];
  expect(await seedPresent()).toBe(false);
  await expect(readSeed('test')).rejects.toBeInstanceOf(SeedMissingError);
});

test('guarding keeps a copy until the guarded item is read back (C-03)', async () => {
  mockPasscode = false;
  const keys = await saveWallet({ mnemonic: words, birthdayHeight: 7 }, 'u');
  expect(keys.guarded).toBe(false);
  mockPasscode = true;
  // The guarded add fails: the phrase must still be on the phone.
  mockFailAddFor = SEED;
  await expect(guardIfPossible(keys)).rejects.toThrow();
  expect(mockStore[OLD].password).toBe(words);
  expect(await readSeed('test')).toBe(words);
  // Next start: the interrupted move is finished from the copy.
  mockFailAddFor = null;
  const moved = await migrateOldWallet(async () => 'u', keys);
  expect(moved?.guarded).toBe(true);
  expect(mockStore[SEED].guarded).toBe(true);
  expect(mockStore[OLD]).toBeUndefined();
  expect(JSON.parse(mockStore[WALLET].username).guarded).toBe(true);
});

test('a cancelled read-back leaves both items in place', async () => {
  mockStore[OLD] = { username: '9', password: words, guarded: false };
  mockCancelGuardedRead = true;
  await expect(migrateOldWallet(async () => 'u')).rejects.toThrow();
  expect(mockStore[OLD].password).toBe(words);
});

test('without a passcode the move is read back too, without a prompt (C-08)', async () => {
  mockPasscode = false;
  mockStore[OLD] = { username: '9', password: words, guarded: false };
  const keys = await migrateOldWallet(async () => 'u');
  expect(keys?.guarded).toBe(false);
  expect(mockStore[SEED].password).toBe(words);
  expect(mockStore[OLD]).toBeUndefined();
});

// Tester bug, 22 Nov: saving failed at once on an iPhone without Face ID.
describe('the access rule follows what the iPhone has', () => {
  test('Face ID set up: Face ID or the passcode, as before', async () => {
    const keys = await saveWallet({ mnemonic: words, birthdayHeight: 1 }, 'u');
    expect(keys.guarded).toBe(true);
    expect(mockStore[SEED].rule).toBe('Biometry');
  });

  test('a passcode but no Face ID: guarded by the passcode, no error', async () => {
    mockBiometry = false;
    const keys = await saveWallet({ mnemonic: words, birthdayHeight: 1 }, 'u');
    expect(keys.guarded).toBe(true);
    expect(mockStore[SEED].rule).toBe('Passcode');
    expect(await readSeed('Show')).toBe(words);
  });

  test('no passcode at all: stored on this iPhone only, unguarded', async () => {
    mockPasscode = false;
    const keys = await saveWallet({ mnemonic: words, birthdayHeight: 1 }, 'u');
    expect(keys.guarded).toBe(false);
    expect(mockStore[SEED].rule).toBeUndefined();
  });

  test('a phrase saved with Face ID keeps its rule and still reads', async () => {
    await saveWallet({ mnemonic: words, birthdayHeight: 1 }, 'u');
    mockBiometry = false; // Face ID removed later
    expect(mockStore[SEED].rule).toBe('Biometry');
    expect(await readSeed('Show')).toBe(words);
  });

  test('moving an old phrase works without Face ID too', async () => {
    mockBiometry = false;
    mockStore[OLD] = { username: '7', password: words, guarded: false };
    const keys = await migrateOldWallet(async () => 'uview1m');
    expect(keys?.guarded).toBe(true);
    expect(mockStore[SEED].rule).toBe('Passcode');
    expect(OLD in mockStore).toBe(false);
  });
});

test('a guarded phrase left by an earlier install does not block saving', async () => {
  // freshInstall.ts normally removes it first; even if it did not, the
  // Keychain library deletes the item before adding the new one, and a
  // delete needs no Face ID, so it cannot cause errSecAuthFailed.
  mockBiometry = false;
  mockStore[SEED] = {
    username: 'seed',
    password: 'old words',
    guarded: true,
    rule: 'Biometry',
  };
  await saveWallet({ mnemonic: words, birthdayHeight: 1 }, 'u');
  expect(mockStore[SEED].password).toBe(words);
  expect(mockStore[SEED].rule).toBe('Passcode');
});
