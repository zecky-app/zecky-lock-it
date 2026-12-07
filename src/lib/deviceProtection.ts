import * as Keychain from 'react-native-keychain';

// What iOS can guard the recovery phrase with on this iPhone, asked without
// any prompt (LocalAuthentication through the Keychain library):
// - 'biometry': a passcode plus Face ID or Touch ID that Zecky may use;
// - 'passcode': a passcode, but no Face ID set up (or Zecky not allowed to
//   use it): the phrase is guarded by the passcode alone;
// - 'none': no passcode, so iOS cannot guard anything.
//
// Tester bug, 22 Nov (build 25): an item whose access rule names Face ID
// cannot be added while no Face ID is set up, even with "or passcode";
// iOS answered errSecAuthFailed (-25293). The rule now follows this check.
export type DeviceProtection = 'biometry' | 'passcode' | 'none';

export async function deviceProtection(): Promise<DeviceProtection> {
  let passcode = false;
  try {
    passcode = (await Keychain.isPasscodeAuthAvailable()) === true;
  } catch {
    passcode = false;
  }
  if (!passcode) return 'none';
  try {
    return (await Keychain.getSupportedBiometryType()) != null
      ? 'biometry'
      : 'passcode';
  } catch {
    return 'passcode';
  }
}

/** Shown instead of starting Create or Restore on an iPhone without a passcode. */
export const NO_PASSCODE =
  'This iPhone has no passcode. Lock it keeps your recovery phrase behind the iPhone passcode, so set one first under Settings › Face ID & Passcode, then come back here.';

/** Said once, on Welcome, when there is a passcode but no Face ID to use. */
export const PASSCODE_ONLY =
  'Face ID is not set up for Zecky on this iPhone, so Lock it will ask for your iPhone passcode instead.';
