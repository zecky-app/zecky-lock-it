// NU8 phase 1, the same rules as Lock it Mac (NetworkUpgrade.swift, NU8Check)
// so every Zecky app agrees. Which height may NU8 be given, from what the
// owner's node or the public servers say? Pure logic, tested in
// __tests__/nu8.test.ts. Nothing here is stored or sent anywhere.

import { NU7_HEIGHT } from './upgrades';

export const NU8_NAME = 'NU8';
/** NU8's consensus branch ID, as given in Zcash Labs' wallet guidance. */
export const NU8_BRANCH_ID = 0x42e13092;

/**
 * Three independent operators, asked only for this check (never for
 * reading or sending), each over its own Tor circuit.
 */
export const NU8_QUORUM_SERVERS = [
  { operator: 'zec.rocks', host: 'zec.rocks', port: 443 },
  { operator: 'ChainSafe', host: 'eu.zec.stardust.rest', port: 443 },
  { operator: 'Zcash Labs', host: 'rpc.fastz.cash', port: 443 },
] as const;

/** What one source said: the next upgrade's name and height ("" and 0: none). */
export interface Nu8Vote {
  name: string;
  height: number;
}

export type Nu8Outcome =
  | { kind: 'none' }
  | { kind: 'agreed'; height: number }
  | { kind: 'disagree' };

export const NU8_DISAGREE_TEXT =
  'Zcash servers disagree about the next network upgrade, so Lock it changes nothing. Sending works as before.';

/**
 * The NU8 height a vote names, if it is a valid one: only NU8 (allowlisted),
 * only after NU7 (forward only).
 */
export function nu8Height(vote: Nu8Vote | null | undefined): number | null {
  if (vote == null) return null;
  if (vote.name.trim().toUpperCase() !== NU8_NAME) return null;
  if (!Number.isSafeInteger(vote.height) || vote.height <= NU7_HEIGHT) {
    return null;
  }
  return vote.height;
}

/**
 * `own`: the owner's node, when Zecky can tell it is theirs (Rock it by the
 * Tailscale name from its code), or null. It decides alone. Otherwise two of
 * the public servers must name the same NU8 height.
 */
export function decideNu8(
  own: Nu8Vote | null,
  servers: (Nu8Vote | null)[],
): Nu8Outcome {
  if (own != null) {
    const h = nu8Height(own);
    return h == null ? { kind: 'none' } : { kind: 'agreed', height: h };
  }
  const heights = servers
    .map(nu8Height)
    .filter((h): h is number => h != null);
  const counts = new Map<number, number>();
  for (const h of heights) counts.set(h, (counts.get(h) ?? 0) + 1);
  for (const [h, c] of counts) if (c >= 2) return { kind: 'agreed', height: h };
  return heights.length >= 2 ? { kind: 'disagree' } : { kind: 'none' };
}

/** A server's answer as one vote; null when it is not about Mainnet. */
export function voteFrom(answer: {
  chainName?: unknown;
  upgradeName?: unknown;
  upgradeHeight?: unknown;
}): Nu8Vote | null {
  if (answer.chainName !== 'main') return null;
  return {
    name: typeof answer.upgradeName === 'string' ? answer.upgradeName : '',
    height: Number(answer.upgradeHeight) || 0,
  };
}
