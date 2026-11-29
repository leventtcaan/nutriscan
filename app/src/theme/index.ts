import { useEffect, useState } from 'react';
import { AccessibilityInfo, useColorScheme } from 'react-native';
import type { Outcome } from '../api/types';

interface BadgeColors {
  background: string;
  text: string;
}

export const colors = {
  light: {
    background: '#FAF9F6',
    surface: '#FFFFFF',
    border: '#D9D1C5',
    controlBorder: '#8A8175',
    text: '#25231F',
    mutedText: '#575149',
    button: '#29486D',
    buttonPressed: '#203A5B',
    buttonText: '#FFFFFF',
    note: { background: '#ECEFF3', text: '#3B4A5D' },
    errorText: '#782C2C',
    outcome: {
      NOT_SUITABLE: { background: '#F7E5E2', text: '#782C2C' },
      CAUTION: { background: '#FAECD5', text: '#66410F' },
      NO_ISSUE_FOUND: { background: '#EBEBE8', text: '#444541' },
      UNVERIFIED: { background: '#EAE8F1', text: '#4A405F' },
    } satisfies Record<Outcome, BadgeColors>,
  },
  dark: {
    background: '#1B1A19',
    surface: '#252321',
    border: '#4A443D',
    controlBorder: '#8F8275',
    text: '#F5F0E9',
    mutedText: '#CEC3B5',
    button: '#BBD5F3',
    buttonPressed: '#A5C6EB',
    buttonText: '#24211E',
    note: { background: '#293340', text: '#DAE4F0' },
    errorText: '#FFD9D5',
    outcome: {
      NOT_SUITABLE: { background: '#472B2B', text: '#FFD9D5' },
      CAUTION: { background: '#43341E', text: '#FFE3AE' },
      NO_ISSUE_FOUND: { background: '#353531', text: '#F0F0E9' },
      UNVERIFIED: { background: '#373043', text: '#EDE1FF' },
    } satisfies Record<Outcome, BadgeColors>,
  },
};

export const spacing = { xs: 8, sm: 12, md: 16, lg: 24, xl: 32 };
export const touchTarget = { minHeight: 48, minWidth: 48 } as const;

export const typography = {
  title: { fontSize: 30, lineHeight: 36, fontWeight: '700' },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 24 },
  note: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  button: { fontSize: 16, lineHeight: 24, fontWeight: '700' },
} as const;

export function useTheme() {
  const isDark = useColorScheme() === 'dark';
  return { colors: isDark ? colors.dark : colors.light, isDark };
}

export function useReducedMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let useInitialPreference = true;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      useInitialPreference = false;
      setReduceMotion(enabled);
    });

    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (useInitialPreference) {
        setReduceMotion(enabled);
      }
    }, () => undefined);

    return () => {
      useInitialPreference = false;
      subscription.remove();
    };
  }, []);

  return reduceMotion;
}
