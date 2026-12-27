import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { ConditionImage } from '../../components/ConditionImage';
import { RoundButton } from '../../components/Screen';
import { hasTranslation, t } from '../../i18n';
import { useSession } from '../../state/session';
import { fixed, spacing, touchTarget, typography, useInsets } from '../../theme';
import { resultConditionName } from '../results/resultsModel';

function words(key: string): string | null {
  return hasTranslation(key) ? t(key) : null;
}

/** To show at school or in a restaurant. Everything on it is in the app, so it works without a connection. */
export function CardScreen({ id, onClose }: { id: string; onClose: () => void }) {
  const { people, catalog, conditionNames } = useSession();
  const insets = useInsets();
  const [english, setEnglish] = useState(false);
  const person = people.find((item) => item.id === id);
  const names = new Map(catalog.map(({ condition_id, name_tr }) => [condition_id, name_tr]));
  // "Annem" is what the family calls her, not how she would introduce herself.
  const relative = [t('who.mother'), t('who.father'), t('who.child')].includes(person?.name ?? '');
  const large = (person?.conditions.length ?? 0) === 1;

  return (
    <View style={[styles.screen, { backgroundColor: person?.color ?? fixed.yellow, paddingTop: insets.top }]}>
      <StatusBar style="dark" />
      <View style={styles.bar}>
        <RoundButton icon="close" label={t('common.close')} color={fixed.ink} onPress={onClose} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={english ? 'Türkçe' : 'English'}
          onPress={() => setEnglish(!english)}
          style={({ pressed }) => [styles.language, pressed && styles.dimmed]}
        >
          <Text maxFontSizeMultiplier={1.6} style={[typography.body, styles.languageText]}>{english ? 'Türkçe' : 'English'}</Text>
        </Pressable>
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
        {person?.name && !relative && (
          <Text style={styles.more}>{t(english ? 'card.helloEn' : 'card.hello', { name: person.name })}</Text>
        )}
        {person?.conditions.map((condition) => {
          const sentence = words(`card.${condition}.${english ? 'en' : 'tr'}`);
          const more = words(`card.${condition}.${english ? 'moreEn' : 'moreTr'}`);
          return (
            <View key={condition} style={styles.condition}>
              <ConditionImage conditionId={condition} size={large ? 170 : 92} plain />
              <Text accessibilityRole="header" accessibilityLanguage={english && sentence ? 'en' : 'tr'}
                style={[styles.sentence, large && styles.sentenceLarge]}
              >
                {sentence ?? resultConditionName(names.get(condition) ?? conditionNames[condition])}
              </Text>
              {more && <Text accessibilityLanguage={english ? 'en' : 'tr'} style={styles.more}>{more}</Text>}
              {!sentence && <Text style={styles.more}>{t(english ? 'card.untranslated' : 'card.general')}</Text>}
            </View>
          );
        })}
        <Text style={styles.source}>NutriScan</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.sm, minHeight: 52 },
  language: { ...touchTarget, justifyContent: 'center', borderRadius: 22, backgroundColor: fixed.ink, paddingHorizontal: spacing.md },
  languageText: { color: fixed.white, fontWeight: '700' },
  dimmed: { opacity: 0.6 },
  scroll: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.lg, gap: 24 },
  condition: { alignItems: 'flex-start', gap: 6 },
  sentence: { fontSize: 33, lineHeight: 38, fontWeight: '800', letterSpacing: -0.5, color: fixed.ink },
  sentenceLarge: { fontSize: 40, lineHeight: 46 },
  more: { fontSize: 22, lineHeight: 29, color: fixed.ink },
  source: { ...typography.note, color: fixed.ink },
});
