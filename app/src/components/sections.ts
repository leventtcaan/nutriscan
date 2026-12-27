import { router } from 'expo-router';
import type { Section } from './BottomBar';

/** Dolap is the root; the other sections stand on it, one at a time, so the back gesture always leads home. */
export function openSection(section: Section): void {
  router.dismissTo('/');
  if (section !== 'pantry') router.push(section === 'family' ? '/family' : '/notebook');
}
