/**
 * Bundles on or off (Jay, 2026-12-12: an on/off like inbundly's, so people
 * can fall back to plain Gmail while they get used to bundles). Off means
 * Gmail exactly as without the extension, except the switch itself in
 * Gmail's top bar. One switch for this browser: every Gmail tab and account
 * follows it at once.
 */
import { signal } from '@preact/signals';
import { storage } from 'wxt/utils/storage';
import { quiet } from './persist';

const item = storage.defineItem<boolean>('local:bundlesOn', { fallback: true });

export const bundlesOn = signal(true);

export async function loadOnOff(): Promise<void> {
  bundlesOn.value = await item.getValue();
  // Another Gmail tab flipped it.
  item.watch((v) => {
    const on = v !== false;
    if (bundlesOn.peek() !== on) bundlesOn.value = on;
  });
}

export function setBundlesOn(on: boolean): void {
  if (bundlesOn.peek() === on) return;
  bundlesOn.value = on;
  quiet(item.setValue(on));
}
