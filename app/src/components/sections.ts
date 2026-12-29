import { router } from 'expo-router';
import type { Section } from './BottomBar';

/** Closing or going back leads to where the page was opened from; home only when nothing is below it. */
export function leave(): void {
  if (router.canGoBack()) router.back();
  else router.dismissTo('/');
}

/** Home is the root; the other sections stand on them, one at a time, so the back gesture always leads home. */
export function openSection(section: Section): void {
  router.dismissTo('/');
  if (section !== 'home') router.push(`/${section}`);
}
