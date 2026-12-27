import { useContext, useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, useColorScheme } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { Outcome } from '../api/types';

interface Pair {
  background: string;
  text: string;
}

const yellow = '#FFD84A';
const ink = '#16181D';

/** Values from docs/prototip/tel.css. */
export const colors = {
  light: {
    paper: '#FFFFFF',
    soft: '#F3F2EE',
    line: '#E3E1DA',
    control: '#8B8982',
    text: ink,
    muted: '#63625D',
    accent: '#2438B8',
    onAccent: '#FFFFFF',
    danger: '#C4301C',
    shelf: { room: '#F1EADC', board: '#D9C6A3', edge: '#B99F74', text: '#2B2418' },
    outcome: {
      NOT_SUITABLE: { background: '#C4301C', text: '#FFFFFF' },
      CAUTION: { background: yellow, text: ink },
      NO_ISSUE_FOUND: { background: '#F3F2EE', text: ink },
      UNVERIFIED: { background: '#F3F2EE', text: ink },
    } satisfies Record<Outcome, Pair>,
  },
  dark: {
    paper: '#191A1F',
    soft: '#26282F',
    line: '#363841',
    control: '#8B8982',
    text: '#F3F2EE',
    muted: '#ABA9A2',
    accent: '#8E9DFF',
    onAccent: ink,
    danger: '#FF8A73',
    shelf: { room: '#2A251E', board: '#5C4B33', edge: '#3B2F20', text: '#F6EEDD' },
    outcome: {
      NOT_SUITABLE: { background: '#C4301C', text: '#FFFFFF' },
      CAUTION: { background: yellow, text: ink },
      NO_ISSUE_FOUND: { background: '#26282F', text: '#F3F2EE' },
      UNVERIFIED: { background: '#26282F', text: '#F3F2EE' },
    } satisfies Record<Outcome, Pair>,
  },
};

/** Colors that sit on the photo or on a coloured surface and are the same in both themes. */
export const fixed = {
  yellow, ink, white: '#FFFFFF', pen: '#DB2F16', violet: '#5B4E8C', night: '#0D0E11', overPhoto: '#0D0E1199',
} as const;

export const spacing = { xs: 8, sm: 12, md: 16, lg: 20, xl: 28 };
export const touchTarget = { minHeight: 44, minWidth: 44 } as const;

export const typography = {
  title: { fontSize: 31, lineHeight: 35, fontWeight: '800', letterSpacing: -0.5 },
  heading: { fontSize: 18, lineHeight: 23, fontWeight: '700' },
  body: { fontSize: 17, lineHeight: 23 },
  note: { fontSize: 15, lineHeight: 20 },
  button: { fontSize: 18, lineHeight: 23, fontWeight: '700' },
  /** Text as printed on a pack. */
  label: {
    fontSize: 21,
    lineHeight: 30,
    fontFamily: Platform.select({ ios: 'AvenirNextCondensed-Medium', default: 'sans-serif-condensed' }),
  },
  /** The pen note next to a marked word. */
  handwriting: { fontSize: 17, lineHeight: 22, fontFamily: Platform.select({ ios: 'Noteworthy-Bold', default: 'cursive' }) },
} as const;

export function useTheme() {
  const isDark = useColorScheme() === 'dark';
  return { colors: isDark ? colors.dark : colors.light, isDark };
}

const noInsets = { top: 0, right: 0, bottom: 0, left: 0 };

export function useInsets() {
  return useContext(SafeAreaInsetsContext) ?? noInsets;
}

// The setting arrives asynchronously; remembering it keeps later screens from starting an animation first.
let lastKnownReduceMotion = false;

export function useReducedMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(lastKnownReduceMotion);

  useEffect(() => {
    let useInitialPreference = true;
    function apply(enabled: boolean) {
      lastKnownReduceMotion = enabled;
      setReduceMotion(enabled);
    }
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      useInitialPreference = false;
      apply(enabled);
    });

    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (useInitialPreference) {
        apply(enabled);
      }
    }, () => undefined);

    return () => {
      useInitialPreference = false;
      subscription.remove();
    };
  }, []);

  return reduceMotion;
}
