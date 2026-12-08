// NU8 phase 1: asks the owner's node, or else three public servers over Tor,
// which upgrade comes next, and keeps the agreed NU8 height in memory for a
// few minutes. Off while NU8_PHASE1 is false: then nothing is asked at all.
// Not used for sending yet: that waits for the engine's NU8 call.

import { NativeModules } from 'react-native';
import { NU8_PHASE1, WALLET_ALIAS } from '../config';
import { decideNu8, NU8_QUORUM_SERVERS, Nu8Outcome, Nu8Vote, voteFrom } from './nu8';
import { getServer, nodeKind, nodeVerified } from './server';

const KEEP_MS = 5 * 60_000;
let last: { at: number; outcome: Nu8Outcome } | null = null;

async function ask(
  host: string,
  port: number,
  overTor: boolean,
): Promise<Nu8Vote | null> {
  const native = NativeModules.RNZcash;
  if (typeof native?.serverInfo !== 'function') return null;
  try {
    return voteFrom(await native.serverInfo(WALLET_ALIAS, host, port, overTor));
  } catch {
    return null;
  }
}

/** The agreed outcome, asked at most every five minutes; 'none' while off. */
export async function checkNu8(now = Date.now()): Promise<Nu8Outcome> {
  if (!NU8_PHASE1) return { kind: 'none' };
  if (last != null && now - last.at < KEEP_MS) return last.outcome;
  const server = getServer();
  // Only a node Zecky can tell is yours decides alone (self-audit N2): Rock
  // it by the Tailscale name from its code. It is asked directly.
  const own = nodeVerified(nodeKind(server))
    ? await ask(server.host, server.port, false)
    : null;
  const servers =
    own != null
      ? []
      : await Promise.all(
          NU8_QUORUM_SERVERS.map(s => ask(s.host, s.port, true)),
        );
  const outcome = decideNu8(own, servers);
  last = { at: now, outcome };
  return outcome;
}

/** For tests and Erase: forget the last answer. */
export function forgetNu8(): void {
  last = null;
}
