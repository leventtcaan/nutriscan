import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { fixed, spacing, touchTarget, typography } from '../../theme';
import { type Answer, ANSWERS, type CardLanguage, cardTitle, type Food } from './cardLanguages';

const QUESTIONS = ['inside', 'touch'] as const;
type Question = typeof QUESTIONS[number];
export type KitchenAnswers = Partial<Record<Question, Answer>>;

/**
 * Handed to a waiter, carried to the kitchen and brought back: they read and answer in their own language, the user
 * reads the answer in Turkish. The answer is theirs; the app only passes it on and never turns it into a result.
 */
export function KitchenCard({ language, foods, answers, onAnswers }: {
  language: CardLanguage; foods: readonly Food[]; answers: KitchenAnswers; onAnswers: (next: KitchenAnswers) => void;
}) {
  const answered = QUESTIONS.filter((question) => answers[question]);
  const say = { accessibilityLanguage: language.code };

  return (
    <View style={styles.card}>
      <Text {...say} style={styles.title}>{cardTitle(language, foods)}</Text>
      <Text {...say} accessibilityRole="header" style={styles.mustNot}>{language.mustNot}</Text>
      {foods.map((id) => <Text {...say} key={id} style={styles.food}>{language.foods[id]}</Text>)}
      <Text {...say} style={styles.text}>{language.medical}</Text>

      <Text {...say} style={[styles.text, styles.ask]}>{language.ask}</Text>
      <Text {...say} style={styles.text}>{language.check}</Text>
      {QUESTIONS.map((question) => (
        <View key={question} style={styles.question}>
          <Text {...say} style={styles.questionText}>{language[question]}</Text>
          <View style={styles.answers}>
            {ANSWERS.map((answer) => {
              const chosen = answers[question] === answer;
              return (
                <Pressable
                  key={answer}
                  testID={`${question}-${answer}`}
                  accessibilityRole="radio"
                  // Both questions have the same three answers, so each one says which it belongs to.
                  accessibilityLabel={`${language.answers[answer]}. ${language[question]}`}
                  accessibilityLanguage={language.code}
                  accessibilityState={{ checked: chosen }}
                  onPress={() => onAnswers({ ...answers, [question]: answer })}
                  style={[styles.answer, chosen && { backgroundColor: fixed.ink }]}
                >
                  <Text style={[styles.answerText, chosen && { color: fixed.white }]}>{language.answers[answer]}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}

      {answered.length > 0 && (
        <View accessibilityLiveRegion="polite" style={styles.reply}>
          <Text accessibilityRole="header" style={styles.replyTitle}>{t('kitchen.reply')}</Text>
          {QUESTIONS.map((question) => (
            <Text key={question} style={[styles.text, !answers[question] && styles.open]}>{t(`kitchen.${question}.${answers[question] ?? 'open'}`)}</Text>
          ))}
          <Text style={[typography.note, { color: fixed.ink }]}>{t('kitchen.notChecked')}</Text>
          <Pressable accessibilityRole="button" onPress={() => onAnswers({})} style={styles.again}>
            <Text style={styles.againText}>{t('kitchen.again')}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.xs },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: fixed.ink },
  mustNot: { fontSize: 32, lineHeight: 38, fontWeight: '800', letterSpacing: -0.4, color: fixed.ink },
  food: { fontSize: 24, lineHeight: 31, fontWeight: '700', color: fixed.ink },
  text: { fontSize: 19, lineHeight: 26, color: fixed.ink },
  ask: { marginTop: spacing.md, fontWeight: '700' },
  question: { gap: spacing.xs, marginTop: spacing.xs },
  questionText: { fontSize: 19, lineHeight: 26, fontWeight: '700', color: fixed.ink },
  answers: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  answer: { ...touchTarget, minHeight: 54, flexGrow: 1, flexBasis: 90, borderRadius: 14, borderWidth: 2, borderColor: fixed.ink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xs },
  answerText: { fontSize: 18, lineHeight: 24, fontWeight: '700', textAlign: 'center', color: fixed.ink },
  reply: { backgroundColor: fixed.white, borderRadius: 18, padding: spacing.md, gap: spacing.xs, marginTop: spacing.md },
  replyTitle: { fontSize: 21, lineHeight: 27, fontWeight: '800', color: fixed.ink },
  open: { fontWeight: '700' },
  again: { ...touchTarget, justifyContent: 'center' },
  againText: { fontSize: 17, lineHeight: 23, fontWeight: '700', color: fixed.brand },
});
