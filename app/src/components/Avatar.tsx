import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import type { Outcome } from '../api/types';
import { t } from '../i18n';
import type { Person } from '../state/people';
import { fixed, useTheme } from '../theme';
import { OutcomeIcon } from './OutcomeIcon';

export function displayName({ name }: Pick<Person, 'name'>): string {
  return name ?? t('who.selfShort');
}

/** Initial on the person's colour, with the outcome at its corner. Decorative: the name is always next to it or read out. */
export const Avatar = memo(function Avatar({ person, size = 44, outcome, absent = false }: {
  person: Pick<Person, 'name' | 'color'>; size?: number; outcome?: Outcome | null; absent?: boolean;
}) {
  const { colors } = useTheme();
  const mark = Math.round(size * 0.5);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: person.color }]}
    >
      <Text allowFontScaling={false} style={{ fontSize: size * 0.44, fontWeight: '800', color: fixed.ink }}>
        {Array.from(displayName(person))[0]?.toLocaleUpperCase('tr-TR') ?? '?'}
      </Text>
      {outcome && (
        <View style={[styles.mark, { backgroundColor: colors.paper, borderRadius: mark }]}><OutcomeIcon outcome={outcome} size={mark} absent={absent} /></View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center' },
  mark: { position: 'absolute', right: -5, bottom: -4, padding: 1 },
});
