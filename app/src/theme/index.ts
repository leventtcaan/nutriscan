import { useContext, useEffect, useState } from 'react';
import { AccessibilityInfo, useColorScheme } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { Outcome } from '../api/types';

interface Pair {
  background: string;
  text: string;
}

const yellow = '#FFD84A';
const ink = '#16181D';

/** Neutral greys, so the only colours on a screen are the results and the main action. */
export const colors = {
  light: {
    paper: '#FFFFFF',
    /** The page behind white groups. */
    canvas: '#F3F4F7',
    soft: '#F0F1F5',
    line: '#E1E3E9',
    control: '#868B96',
    /** The quarters of the ring that are not filled. */
    ringRest: '#C3C7D1',
    text: ink,
    muted: '#5C616C',
    accent: '#2438B8',
    onAccent: '#FFFFFF',
    danger: '#C4301C',
    /** Behind the words that decided an answer. */
    dangerSoft: '#FCEDEA',
    cautionSoft: '#FFF6D6',
    outcome: {
      NOT_SUITABLE: { background: '#C4301C', text: '#FFFFFF' },
      CAUTION: { background: yellow, text: ink },
      NO_ISSUE_FOUND: { background: '#F0F1F5', text: ink },
      UNVERIFIED: { background: '#F0F1F5', text: ink },
    } satisfies Record<Outcome, Pair>,
  },
  dark: {
    paper: '#1C1D22',
    canvas: '#101114',
    soft: '#292B32',
    line: '#373A43',
    control: '#868B96',
    ringRest: '#575B67',
    text: '#F2F3F5',
    muted: '#A9AEB9',
    accent: '#8E9DFF',
    onAccent: ink,
    danger: '#FF8A73',
    dangerSoft: '#3A2320',
    cautionSoft: '#3A3420',
    outcome: {
      NOT_SUITABLE: { background: '#C4301C', text: '#FFFFFF' },
      CAUTION: { background: yellow, text: ink },
      NO_ISSUE_FOUND: { background: '#292B32', text: '#F2F3F5' },
      UNVERIFIED: { background: '#292B32', text: '#F2F3F5' },
    } satisfies Record<Outcome, Pair>,
  },
};

/** Colors that sit on the photo or on a coloured surface and are the same in both themes. */
export const fixed = {
  yellow, ink, brand: '#2438B8', onBrandMuted: '#D5DAF8', white: '#FFFFFF', mark: '#E5341A', night: '#0D0E11', overPhoto: '#0D0E1199',
} as const;

export const spacing = { xs: 8, sm: 12, md: 16, lg: 20, xl: 28 };
export const touchTarget = { minHeight: 44, minWidth: 44 } as const;

export const typography = {
  /** The one sentence of a page that introduces the app. */
  display: { fontSize: 38, lineHeight: 42, fontWeight: '800', letterSpacing: -1 },
  title: { fontSize: 31, lineHeight: 35, fontWeight: '800', letterSpacing: -0.5 },
  heading: { fontSize: 18, lineHeight: 23, fontWeight: '700' },
  body: { fontSize: 17, lineHeight: 23 },
  note: { fontSize: 15, lineHeight: 20 },
  button: { fontSize: 18, lineHeight: 23, fontWeight: '700' },
  largeTitle: { fontSize: 34, lineHeight: 41, fontWeight: '800', letterSpacing: -0.5 },
  section: { fontSize: 21, lineHeight: 27, fontWeight: '700' },
  /** Text as printed on a pack. */
  label: { fontSize: 18, lineHeight: 27 },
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
