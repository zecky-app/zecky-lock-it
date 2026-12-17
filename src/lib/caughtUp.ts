// Send only when up to date (found on Lock it Mac, 21 Nov 2026; Mac fix
// 759b7cf). A payment is built for the chain as the wallet sees it: it
// expires about 40 blocks after the wallet's own height. Priced while the
// wallet is still catching up (for example right after opening Zecky after
// a day away), it can have expired before it is sent, and the network
// refuses it. So nothing is priced, signed or locked in until the wallet
// has checked every block up to within a few of the network's.

/** How many blocks behind still counts as up to date (same as the Mac). */
export const CAUGHT_UP_BLOCKS = 3;

export type CaughtUpAction = 'send' | 'lockIn';

const n = (h: number) => h.toLocaleString('en-US');

/** Null when the wallet may go ahead; otherwise what to tell the person. */
export function caughtUpProblem(
  network: number,
  wallet: number,
  action: CaughtUpAction,
): string | null {
  const ok = network > 0 && wallet > 0 && wallet >= network - CAUGHT_UP_BLOCKS;
  if (ok) return null;
  const verb = action === 'send' ? 'send' : 'lock in';
  const nothing =
    action === 'send' ? 'Nothing was sent.' : 'Nothing was locked in.';
  if (network <= 0 || wallet <= 0) {
    return `Lock it is still catching up with the Zcash network. You can ${verb} once it says Up to date. ${nothing}`;
  }
  return `Lock it is still catching up (block ${n(wallet)} of ${n(
    network,
  )}). You can ${verb} once it says Up to date. ${nothing}`;
}

/** When the network could not be asked how far it is. */
export function caughtUpUnknown(action: CaughtUpAction): string {
  return action === 'send'
    ? 'Lock it could not check with the network that it is up to date. Nothing was sent. Try again in a moment.'
    : 'Lock it could not check with the network that it is up to date. Nothing was locked in. Try again in a moment.';
}

/**
 * NU8 safety net (7 Dec 2026): the server reports the NU8 upgrade, which
 * this version of the Zcash engine does not know yet. Syncing and receiving
 * go on; a payment built now would use the old rules and be refused.
 */
export function upgradeAhead(
  action: CaughtUpAction,
  height?: number | null,
): string {
  // Same wording as Lock it Mac; the block only when it is known.
  const at =
    height != null && height > 0 ? ` at block ${n(height)}` : '';
  return action === 'send'
    ? `The Zcash network upgrades to NU8${at}. Sending waits for a Zecky update. Your Zcash is safe and receiving keeps working. Nothing was sent.`
    : `The Zcash network upgrades to NU8${at}. Locking in waits for a Zecky update. Your Zcash is safe and receiving keeps working. Nothing was locked in.`;
}
