import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, Share, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/Text';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { isFamilyWord, shareKeyOf } from '../../state/people';
import { useSession } from '../../state/session';
import { fixed, spacing, touchTarget, typography, useTheme } from '../../theme';
import { conditionNames } from '../results/resultsModel';
import { sharePicture } from '../share/sharePicture';
import { endOf, MAX_NAME, type Stay, STAYS, untilText, writeCode } from './guestCode';
import { hostMessage } from './hostText';
import { QrCode } from './QrCode';

/** Before going to someone's home: a code for a host with the app, a message for one without. */
export function VisitScreen({ id, onBack }: { id: string; onBack: () => void }) {
  const { people, catalog, conditionNames: remembered } = useSession();
  const { colors } = useTheme();
  const [way, setWay] = useState<'code' | 'message' | null>(null);
  const person = people.find((item) => item.id === id);
  if (!person || person.conditions.length === 0) {
    return <Screen onBack={onBack}><Text style={[typography.body, { color: colors.text }]}>{t('person.missing')}</Text></Screen>;
  }
  if (way === 'message') return <Message start={hostMessage(person)} onBack={() => setWay(null)} />;
  if (way === 'code') {
    return <Code id={id} name={person.name} conditions={person.conditions} names={conditionNames(person.conditions, catalog, remembered)} onBack={() => setWay(null)} />;
  }
  return (
    <Screen background={colors.canvas} onBack={onBack} title={t('visit.open')}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.title, styles.question, { color: colors.text }]}>{t('visit.question')}</Text>
      {([['code', 'visit.hasApp'], ['message', 'visit.noApp']] as const).map(([next, key]) => (
        <Pressable
          key={next}
          accessibilityRole="button"
          accessibilityLabel={t(key)}
          accessibilityHint={t(`${key}Note`)}
          onPress={() => setWay(next)}
          style={({ pressed }) => [styles.way, { backgroundColor: colors.paper }, pressed && styles.dimmed]}
        >
          <View style={styles.fill}>
            <Text style={[styles.wayTitle, { color: colors.text }]}>{t(key)}</Text>
            <Text style={[typography.body, { color: colors.muted }]}>{t(`${key}Note`)}</Text>
          </View>
          <Icon name="forward" size={20} color={colors.text} />
        </Pressable>
      ))}
    </Screen>
  );
}

function Code({ id, name: known, conditions, names, onBack }: {
  id: string; name: string | null; conditions: readonly string[]; names: readonly string[]; onBack: () => void;
}) {
  const { colors } = useTheme();
  const [name, setName] = useState(isFamilyWord(known) ? '' : known ?? '');
  const [stay, setStay] = useState<Stay>('today');
  const [key, setKey] = useState<string | null>(null);
  const [keyFailed, setKeyFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  /** When this code was made. Every change makes a newer one, and so does coming back to the page another day. */
  const [madeAt, setMadeAt] = useState(() => Date.now());
  const picture = useRef<View>(null);
  const sending = useRef(false);

  useEffect(() => {
    let active = true;
    setKeyFailed(false);
    shareKeyOf(id).then((next) => { if (active) setKey(next); }, () => { if (active) setKeyFailed(true); });
    return () => { active = false; };
  }, [attempt, id]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') setMadeAt(Date.now()); });
    return () => subscription.remove();
  }, []);

  const typed = name.trim();
  const until = endOf(stay, madeAt);
  const code = key && typed && writeCode({ key, name: typed, conditions: [...conditions], sharedAt: madeAt, until });

  async function send() {
    if (sending.current) return;
    if (until <= Date.now()) return setMadeAt(Date.now());
    sending.current = true;
    setFailed(false);
    const sent = await sharePicture(picture, 'misafir-kodu.png').catch(() => false);
    if (!sent) setFailed(true);
    sending.current = false;
  }

  return (
    <Screen
      onBack={onBack}
      title={t('visit.open')}
      footer={code && (
        <>
          {failed && <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={[typography.note, styles.center, { color: colors.danger }]}>{t('visit.error')}</Text>}
          {/* Pictures can only be shared from an iPhone so far; elsewhere a screenshot does the same. */}
          {Platform.OS === 'ios' && <Button icon="share" label={t('visit.sendCode')} onPress={() => void send()} />}
          <Text style={[typography.note, styles.center, { color: colors.muted }]}>
            {[t('visit.sideBySide'), Platform.OS !== 'ios' && t('visit.screenshot')].filter(Boolean).join(' ')}
          </Text>
        </>
      )}
    >
      <Text style={[typography.body, styles.label, { color: colors.text }]}>{t('visit.name')}</Text>
      <TextInput
        accessibilityLabel={t('visit.name')}
        autoCapitalize="words"
        autoCorrect={false}
        maxLength={MAX_NAME}
        placeholder={t('who.placeholder')}
        placeholderTextColor={colors.muted}
        value={name}
        onChangeText={(value) => { setName(value); setMadeAt(Date.now()); }}
        returnKeyType="done"
        style={[typography.button, styles.input, { color: colors.text, backgroundColor: colors.soft }]}
      />
      <Text style={[typography.body, styles.label, { color: colors.text }]}>{t('visit.stay')}</Text>
      <View accessibilityRole="radiogroup" style={styles.stays}>
        {/* On a Sunday the weekend ends today. */}
        {STAYS.filter((item) => item !== 'weekend' || endOf('weekend', madeAt) !== endOf('today', madeAt)).map((item) => (
          <Pressable
            key={item}
            accessibilityRole="radio"
            accessibilityLabel={t(`visit.${item}`)}
            accessibilityState={{ checked: stay === item }}
            onPress={() => { setStay(item); setMadeAt(Date.now()); }}
            style={[styles.stay, { backgroundColor: stay === item ? colors.text : colors.soft }]}
          >
            <Text style={[typography.body, styles.strong, { color: stay === item ? colors.paper : colors.text }]}>{t(`visit.${item}`)}</Text>
          </Pressable>
        ))}
      </View>
      {code ? (
        <>
          <View ref={picture} collapsable={false} style={styles.picture}>
            <Text allowFontScaling={false} style={styles.pictureName}>{typed}</Text>
            <QrCode text={code} size={270} label={t('visit.codeLabel', { name: typed })} />
            <Text allowFontScaling={false} style={styles.pictureText}>{t('visit.howTo')}</Text>
          </View>
          <Text style={[typography.body, { color: colors.text }]}>{t('visit.sees', { name: typed, conditions: names.join(', '), until: untilText(until) })}</Text>
          <Text style={[typography.note, styles.gap, { color: colors.muted }]}>{t('visit.change')}</Text>
        </>
      ) : keyFailed ? (
        <>
          <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={[typography.body, styles.gap, { color: colors.danger }]}>{t('visit.codeError')}</Text>
          <Button variant="text" align="start" label={t('common.retry')} onPress={() => setAttempt(attempt + 1)} />
        </>
      ) : !typed && <Text style={[typography.body, styles.gap, { color: colors.muted }]}>{t('visit.nameFirst')}</Text>}
    </Screen>
  );
}

function Message({ start, onBack }: { start: string; onBack: () => void }) {
  return <Draft title={t('visit.messageTitle')} note={t('visit.messageNote')} after={t('visit.afterPhoto')} send={t('visit.sendMessage')} start={start} onBack={onBack} />;
}

/** A text the app wrote and the user sends as their own, so every word can be changed first. */
export function Draft({ title, note, after, send, start, onBack }: {
  title: string; note: string; after?: string; send: string; start: string; onBack: () => void;
}) {
  const { colors } = useTheme();
  /** Null until the user changes something: until then a better draft may still replace it. */
  const [edited, setEdited] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const text = edited ?? start;
  return (
    <Screen
      onBack={onBack}
      footer={(
        <>
          {failed && <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={[typography.note, styles.center, { color: colors.danger }]}>{t('visit.error')}</Text>}
          <Button
            icon="share"
            label={send}
            disabled={!text.trim()}
            onPress={() => {
              setFailed(false);
              Share.share({ message: text.trim() }).catch(() => setFailed(true));
            }}
          />
        </>
      )}
    >
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.title, { color: colors.text }]}>{title}</Text>
      <Text style={[typography.body, { color: colors.muted }]}>{note}</Text>
      <TextInput
        accessibilityLabel={title}
        multiline
        textAlignVertical="top"
        value={text}
        onChangeText={setEdited}
        style={[typography.body, styles.draft, { color: colors.text, backgroundColor: colors.soft }]}
      />
      {after && <Text style={[typography.note, { color: colors.muted }]}>{after}</Text>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { textAlign: 'center' },
  strong: { fontWeight: '700' },
  dimmed: { opacity: 0.6 },
  gap: { marginTop: spacing.xs },
  question: { marginBottom: spacing.md },
  way: { ...touchTarget, minHeight: 104, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderRadius: 20, padding: spacing.md, marginBottom: spacing.sm },
  wayTitle: { fontSize: 24, lineHeight: 30, fontWeight: '800' },
  label: { fontWeight: '700', marginTop: spacing.sm, marginBottom: 6 },
  input: { ...touchTarget, minHeight: 54, borderRadius: 14, paddingHorizontal: spacing.md, fontWeight: '500' },
  stays: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  stay: { ...touchTarget, justifyContent: 'center', borderRadius: 22, paddingHorizontal: spacing.md },
  // Sent as a picture, so it looks the same whatever this phone's theme or text size is.
  picture: { alignSelf: 'center', alignItems: 'center', width: 310, backgroundColor: fixed.yellow, borderRadius: 22, padding: 18, gap: 12, marginVertical: spacing.md },
  pictureName: { fontSize: 26, lineHeight: 32, fontWeight: '800', color: fixed.ink },
  pictureText: { fontSize: 15, lineHeight: 20, fontWeight: '700', textAlign: 'center', color: fixed.ink },
  draft: { minHeight: 170, borderRadius: 18, padding: spacing.md, marginVertical: spacing.sm },
});
