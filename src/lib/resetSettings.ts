import { resetAskWhen } from './askWhen';
import { resetFaceDownOn } from './faceDown';
import { resetOpenWait } from './openWait';
import { clearSent } from './sentLog';
import { resetServers } from './server';
import { resetDisplaySettings } from './settings';
import { resetTor } from './tor';
import { resetTour } from './tour';
import { resetMoment } from './holding';
import { resetThemeMode } from '../theme';

/**
 * Puts every setting back to how a fresh install starts: servers (including
 * a Rock it home node), Tor, theme, unit, hidden amounts, Flip to hide, currency and
 * the wait before opening the lock and when Zecky asks it is you.
 *
 * Call only after the wallet screen has closed: changing the server or Tor
 * while a wallet is running restarts it.
 */
export function resetAllSettings(): void {
  resetServers();
  resetTor();
  resetThemeMode();
  resetDisplaySettings();
  resetFaceDownOn();
  resetOpenWait();
  resetAskWhen();
  clearSent();
  resetTour();
  resetMoment();
}
