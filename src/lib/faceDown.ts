// Flip to hide (build 26, same as Pocket build 77): turn the phone face down and back, and the main
// screen's amounts hide; do it again and they return, like tapping the eye.
// On by default, a switch in Settings. The sensor runs only while the main
// screen listens (FaceDown.m).

import { useEffect, useRef } from 'react';
import {
  NativeEventEmitter,
  NativeModules,
  Platform,
  Settings,
} from 'react-native';

const KEY = 'zecky.facedown.on';

export function loadFaceDownOn(): boolean {
  try {
    if (Platform.OS !== 'ios') return false;
    const v = Settings.get(KEY);
    return v == null ? true : v === true || v === 1;
  } catch {
    return true;
  }
}

export function saveFaceDownOn(on: boolean): void {
  try {
    if (Platform.OS === 'ios') Settings.set({ [KEY]: on });
  } catch {
    // Applies until the app is closed.
  }
}

/** Erase: back to the default (on). */
export function resetFaceDownOn(): void {
  try {
    if (Platform.OS === 'ios') Settings.set({ [KEY]: null });
  } catch {
    // The main screen reads it again when a wallet opens.
  }
}

/**
 * Calls `onFlip` each time the phone is turned face down while `enabled`:
 * the main screen uses it to switch the amounts between hidden and shown,
 * like tapping the eye.
 */
export function useFaceDownFlip(enabled: boolean, onFlip: () => void): void {
  const latest = useRef(onFlip);
  latest.current = onFlip;
  useEffect(() => {
    const native = NativeModules.FaceDown;
    if (!enabled || native == null) return;
    const emitter = new NativeEventEmitter(native);
    const sub = emitter.addListener('faceDown', (e: { down?: boolean }) => {
      if (e?.down === true) latest.current();
    });
    return () => sub.remove();
  }, [enabled]);
}
