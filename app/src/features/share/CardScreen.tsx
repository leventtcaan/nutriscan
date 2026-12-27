import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { ConditionImage } from '../../components/ConditionImage';
import { RoundButton } from '../../components/Screen';
import { hasTranslation, t } from '../../i18n';
import { useSession } from '../../state/session';
import { fixed, spacing, touchTarget, typography, useInsets } from '../../theme';
import { resultConditionName, shortConditionName } from '../results/resultsModel';
import { CARD_LANGUAGES, type CardLanguage, isFood } from './cardLanguages';
import { type KitchenAnswers, KitchenCard } from './KitchenCard';

function words(key: string): string | null {
  return hasTranslation(key) ? t(key) : null;
}

/** To show at school or in a restaurant. Everything on it is in the app, so it works without a connection. */
export function CardScreen({ id, onClose }: { id: string; onClose: () => void }) {
  const { people, catalog, conditionNames } = useSession();
  const insets = useInsets();
  /** Null is Turkish. */
  const [code, setCode] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [answers, setAnswers] = useState<KitchenAnswers>({});
  const language = CARD_LANGUAGES.find((item) => item.code === code);
  const person = people.find((item) => item.id === id);
  const names = new Map(catalog.map(({ condition_id, name_tr }) => [condition_id, name_tr]));
  // "Annem" is what the family calls her, not how she would introduce herself.
  const relative = [t('who.mother'), t('who.father'), t('who.child')].includes(person?.name ?? '');
  const large = (person?.conditions.length ?? 0) === 1;

  const foods = (person?.conditions ?? []).filter(isFood);
  const others = (person?.conditions ?? []).filter((id) => !isFood(id));
  const nameOf = (id: string) => resultConditionName(names.get(id) ?? conditionNames[id]);

  function choose(next: string | null) {
    if (next !== code) setAnswers({});
    setCode(next);
    setChoosing(false);
  }

  function renderChoice() {
    return (
      <View>
        <Text accessibilityRole="header" style={styles.sentence}>{t('card.choose')}</Text>
        {[{ code: null, name: 'Türkçe', nameTr: '' }, ...CARD_LANGUAGES].map((item) => (
          <Pressable
            key={item.name}
            accessibilityRole="radio"
            accessibilityLabel={item.nameTr || item.name}
            accessibilityState={{ checked: item.code === code }}
            onPress={() => choose(item.code)}
            style={({ pressed }) => [styles.option, pressed && styles.dimmed]}
          >
            <Text style={[styles.optionText, item.code === code && styles.chosen]}>{item.name}</Text>
            {item.nameTr !== '' && <Text style={styles.source}>{item.nameTr}</Text>}
          </Pressable>
        ))}
        {CARD_LANGUAGES.some(({ reviewed }) => !reviewed) && <Text style={[styles.source, styles.draft]}>{t('card.draft')}</Text>}
      </View>
    );
  }

  function renderForeign(foreign: CardLanguage) {
    const said = others.filter((id) => foreign.sentences[id]);
    const missing = others.filter((id) => !foreign.sentences[id]);
    return (
      <>
        {/* First, because it is for the user: what they hand over does not ask about these. */}
        {(missing.length > 0 || !foreign.reviewed) && (
          <View style={styles.forUser}>
            {missing.length > 0 && (
              <Text style={[styles.source, styles.chosenText]}>{t('card.notThere', { names: missing.map((id) => shortConditionName(id, nameOf(id))).join(', ') })}</Text>
            )}
            {!foreign.reviewed && <Text style={styles.source}>{t('card.draftOne')}</Text>}
          </View>
        )}
        {foods.length > 0 && <KitchenCard language={foreign} foods={foods} answers={answers} onAnswers={setAnswers} />}
        {said.map((id) => (
          <View key={id} style={styles.condition}>
            <Text accessibilityRole="header" accessibilityLanguage={foreign.code} style={styles.sentence}>{foreign.sentences[id][0]}</Text>
            <Text accessibilityLanguage={foreign.code} style={styles.more}>{foreign.sentences[id][1]}</Text>
          </View>
        ))}
      </>
    );
  }

  function renderTurkish() {
    return (
      <>
        {person?.name && !relative && <Text style={styles.more}>{t('card.hello', { name: person.name })}</Text>}
        {person?.conditions.map((condition) => {
          const sentence = words(`card.${condition}.tr`);
          const more = words(`card.${condition}.moreTr`);
          return (
            <View key={condition} style={styles.condition}>
              <ConditionImage conditionId={condition} size={large ? 170 : 92} plain />
              <Text accessibilityRole="header" style={[styles.sentence, large && styles.sentenceLarge]}>{sentence ?? nameOf(condition)}</Text>
              <Text style={styles.more}>{more ?? t('card.general')}</Text>
            </View>
          );
        })}
      </>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: person?.color ?? fixed.yellow, paddingTop: insets.top }]}>
      <StatusBar style="dark" />
      <View style={styles.bar}>
        <RoundButton icon="close" label={t('common.close')} color={fixed.ink} onPress={onClose} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('card.languageLabel', { name: language?.nameTr ?? 'Türkçe' })}
          accessibilityState={{ expanded: choosing }}
          onPress={() => setChoosing(!choosing)}
          style={({ pressed }) => [styles.language, pressed && styles.dimmed]}
        >
          <Text maxFontSizeMultiplier={1.6} style={[typography.body, styles.languageText]}>{language ? language.name : t('card.language')}</Text>
        </Pressable>
      </View>
      {/* The key starts every view at its top; an answer does not change it. */}
      <ScrollView key={choosing ? 'choosing' : code ?? 'tr'} style={styles.scroll} contentContainerStyle={[styles.content, (language || choosing) && styles.fromTop, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
        {choosing ? renderChoice() : language ? renderForeign(language) : renderTurkish()}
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
  // Not centred: the answers must stay where they are when the reply appears under them.
  fromTop: { justifyContent: 'flex-start', paddingTop: spacing.xs },
  condition: { alignItems: 'flex-start', gap: 6 },
  sentence: { fontSize: 33, lineHeight: 38, fontWeight: '800', letterSpacing: -0.5, color: fixed.ink },
  sentenceLarge: { fontSize: 40, lineHeight: 46 },
  option: { ...touchTarget, minHeight: 60, justifyContent: 'center', borderBottomWidth: 1.5, borderColor: fixed.ink },
  optionText: { fontSize: 24, lineHeight: 30, fontWeight: '600', color: fixed.ink },
  chosen: { fontWeight: '800', textDecorationLine: 'underline' },
  chosenText: { fontWeight: '800' },
  forUser: { backgroundColor: fixed.white, borderRadius: 14, padding: spacing.sm, gap: 4 },
  draft: { marginTop: spacing.md },
  more: { fontSize: 22, lineHeight: 29, color: fixed.ink },
  source: { ...typography.note, color: fixed.ink },
});
