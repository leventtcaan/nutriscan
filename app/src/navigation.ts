import { useNavigation, useRoute } from '@react-navigation/native';

// Expo SDK 54's router does not export these; newer ones do. Screens import from here, so an SDK change touches one file.
export { useIsFocused, usePreventRemove } from '@react-navigation/native';

/** Names of the pages under this one. */
export function useStackBelow(): string[] {
  const { key } = useRoute();
  const routes = useNavigation().getState()?.routes ?? [];
  const at = routes.findIndex((route) => route.key === key);
  return routes.slice(0, Math.max(at, 0)).map(({ name }) => name);
}
