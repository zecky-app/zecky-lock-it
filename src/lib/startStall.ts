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
