// Found in a restore test (li-t16 / e7): when the wallet server cannot be
// reached at start, the Zcash engine reports no error and Home said
// "Connecting…" for as long as it took. After a while without any answer,
// Home says so and offers another server. Display only: no extra requests.

/** How long "Connecting…" may last before Home says the server is not answering. */
export const START_SLOW_MS = 60_000;
/** Over Tor the first connection takes longer. */
export const START_SLOW_TOR_MS = 120_000;

export interface StartState {
  /** The wallet's status: 'STARTING' until the engine has reported. */
  status: string;
  /** 0 until the server has told the engine the network height. */
  networkHeight: number;
  /** The phone has an internet connection. */
  online: boolean;
  /** When this start began (ms). */
  since: number;
  /** Tor is wanted for this wallet. */
  tor: boolean;
}

/** True when the start has waited too long without any answer from the server. */
export function startStalled(state: StartState, now: number): boolean {
  if (!state.online || state.status !== 'STARTING' || state.networkHeight > 0) {
    return false;
  }
  const limit = state.tor ? START_SLOW_TOR_MS : START_SLOW_MS;
  return now - state.since >= limit;
}

// Found on 17 Dec 2026 (NU8): a server that answers but never finishes one
// sync step (Rock it's subtree roots took over 30 s) looked the same as a
// server that does not answer. The engine counts failures per step (sync
// timing, in memory only); Home names the step that failed during this start.

/** Plain words for the sync steps a start can fail in. */
const STEP_WORDS: Record<string, string> = {
  validateServer: 'the server check',
  fetchUTXO: 'the transparent check',
  handleSaplingParams: 'the proving files',
  updateSubtreeRoots: "the chain's tree data",
  updateChainTip: 'the newest block',
  download: 'the block download',
  scan: 'the block check',
  enhance: 'the transaction details',
};

/** Failures per step since `before` was taken: only the steps that failed again. */
export function newFailures(
  before: Record<string, number>,
  now: Record<string, number>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [step, count] of Object.entries(now)) {
    const added = count - (before[step] ?? 0);
    if (added > 0) out[step] = added;
  }
  return out;
}

/**
 * The step this start keeps failing in, in plain words, or null when no step
 * failed (then the server really did not answer).
 */
export function stalledStep(failures: Record<string, number>): string | null {
  let worst: string | null = null;
  let most = 0;
  for (const [step, count] of Object.entries(failures)) {
    if (count > most) {
      most = count;
      worst = step;
    }
  }
  if (worst == null) return null;
  return STEP_WORDS[worst] ?? 'one sync step';
}

/** What Home says when a start stalls. */
export function stalledMessage(server: string, step: string | null): string {
  return step == null
    ? `The wallet server (${server}) is not answering. Zecky keeps trying; your Zcash is safe either way.`
    : `The wallet server (${server}) answers, but ${step} does not finish. Zecky keeps trying; your Zcash is safe either way.`;
}
