import { useEffect, useState } from 'react';
import { Alert, AppState, Pressable, StyleSheet, View } from 'react-native';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { Avatar, displayName } from '../../components/Avatar';
import { CardRow } from '../../components/Card';
import { Icon } from '../../components/Icon';
import { OutcomeIcon } from '../../components/OutcomeIcon';
import { Text, TextInput } from '../../components/Text';
import { Button } from '../../components/Button';
import { RoundButton, Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { type Person, readyPeople, showPerson, useAskedConditions } from '../../state/people';
import { useSession } from '../../state/session';
import { useSettings } from '../../state/settings';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { NutritionCard } from '../nutrition/NutritionCard';
import { RING_FIELDS, ringAllowed } from '../nutrition/ring';
import { capitalize } from '../review/reviewModel';
import { badge } from './badge';
import { Ingredients } from '../results/Ingredients';
import { evaluator, type ReadLabel, useEvaluations } from './evaluations';
import { getPantry, usePantry } from './pantry';
import { ShelfNotice } from './ShelfNotice';
import { daysSince, isOld, type Product, type Shelf } from './pantryStore';
import { Pack } from './Pack';

function checkedText(time: number, now: number): string {
  const date = new Date(time);
  return date.toDateString() === new Date(now).toDateString()
    ? t('product.checkedToday')
    : t('product.checked', { date: date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }) });
}

/** Nothing is asked for here: a kept label is corrected on its result, where the answer changes with it. */
const NOTHING_TO_ADD: ReadonlySet<string> = new Set(RING_FIELDS);

const NOT_READ: ReadLabel = { mentions: [], words: [] };

/** What the kept label means for each person now. A row opens the full result on that person. */
function Answers({ product, client, onOpen }: { product: Product; client: ApiClient; onOpen: () => void }) {
  const { colors } = useTheme();
  const session = useSession();
  const conditions = useAskedConditions();
  useEvaluations();
  useEffect(() => {
    evaluator.want([product], conditions, client);
  }, [client, conditions, product]);
  const people = readyPeople(session);

  function open(person: Person) {
    showPerson(person);
    onOpen();
  }

  return (
    <View style={styles.answers}>
      {people.map((person, index) => {
        const { outcome: found, clear, status, why, open: still } = badge(product, [person], conditions);
        const outcome = found ?? (clear ? 'NO_ISSUE_FOUND' : null);
        const said = outcome && (still?.headline ?? t(`outcome.${outcome}`));
        const lines = [outcome && t(`outcome.${outcome}`), still?.headline, still ? still.line : why && capitalize(why), status && t(`pantry.${status}`)].filter(Boolean);
        return (
          <CardRow key={person.id} first={index === 0} last={index === people.length - 1}>
            <Pressable
              testID="product-answer"
              accessibilityRole="button"
              accessibilityLabel={[displayName(person), ...lines].join('. ')}
              onPress={() => open(person)}
              style={({ pressed }) => [styles.answer, pressed && styles.dimmed]}
            >
              <Avatar person={person} size={40} />
              <View style={styles.fill}>
                <Text maxFontSizeMultiplier={1.7} style={[typography.note, { color: colors.muted }]}>{displayName(person)}</Text>
                {outcome && <Text maxFontSizeMultiplier={1.7} style={[typography.heading, { color: outcome === 'NOT_SUITABLE' ? colors.danger : colors.text }]}>{said}</Text>}
                {(why || still) && <Text maxFontSizeMultiplier={1.7} numberOfLines={3} style={[typography.note, { color: colors.muted }]}>{still ? [t('outcome.UNVERIFIED'), still.line].filter(Boolean).join(t('results.separator')) : capitalize(why!)}</Text>}
                {status && <Text maxFontSizeMultiplier={1.7} style={[typography.note, { color: colors.muted }]}>{t(`pantry.${status}`)}</Text>}
              </View>
              {outcome && <OutcomeIcon outcome={outcome} size={28} absent={still?.kind === 'absent'} />}
              <Icon name="forward" size={18} color={colors.muted} />
            </Pressable>
          </CardRow>
        );
      })}
    </View>
  );
}

/** Until everyone has an answer the values stand alone: neither the ring nor a reason for its absence would be true yet. */
function Nutrition({ product }: { product: Product }) {
  const { colors } = useTheme();
  const { ring } = useSettings();
  const conditions = useAskedConditions();
  useEvaluations();
  const outcomes = evaluator.outcomes(product, conditions);
  const shown = !ring || !outcomes ? 'off' : ringAllowed(conditions.map((id) => outcomes[id])) ? 'shown' : 'hidden';
  return <NutritionCard draft={product} ring={shown} absent={NOTHING_TO_ADD} onAdd={() => {}} />;
}

interface ProductScreenProps {
  id: string;
  client?: ApiClient;
  onBack: () => void;
  onResult: (product: Product) => void;
  onLookAgain: (id: string) => void;
}

/** Until the service has answered, the words of the label are all there is. */
function Label({ product }: { product: Product }) {
  const conditions = useAskedConditions();
  useEvaluations();
  const { mentions, words } = evaluator.label(product, conditions) ?? NOT_READ;
  return <Ingredients text={product.ingredientsText} mentions={mentions} words={words} />;
}

export function ProductScreen({ id, client = api, onBack, onResult, onLookAgain }: ProductScreenProps) {
  const { status, products } = usePantry();
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [now, setNow] = useState(Date.now);
  const product = products.find((item) => item.id === id);

  useEffect(() => {
    void getPantry().load();
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      clearTimeout(timer);
      const time = Date.now();
      setNow(time);
      const midnight = new Date(time);
      midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(refresh, midnight.getTime() - time);
    }
    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  if (!product) {
    return (
      <Screen background={colors.canvas} onBack={onBack}>
        {status !== 'loading' && <Text accessibilityLiveRegion="polite" style={[typography.body, { color: colors.text }]}>{t(status === 'error' ? 'pantry.loadError' : 'product.missing')}</Text>}
        {status === 'error' && <Button label={t('common.retry')} variant="text" align="start" onPress={() => void getPantry().load()} />}
      </Screen>
    );
  }

  const old = isOld(product, now);
  const pictured = Boolean(product.picture ?? product.photo);

  async function rename() {
    if (!name?.trim() || renaming) return;
    setRenaming(true);
    setFailed(false);
    try {
      await getPantry().update(id, { name: name.trim() });
      setName(null);
    } catch {
      setFailed(true);
    } finally {
      setRenaming(false);
    }
  }

  async function move(shelf: Shelf) {
    setFailed(false);
    await getPantry().update(id, { shelf }).catch(() => setFailed(true));
  }

  function confirmRemove(name: string) {
    Alert.alert(t('product.removeTitle', { name }), t('product.removeBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('product.removeConfirm'),
        style: 'destructive',
        onPress: () => {
          setFailed(false);
          getPantry().remove(id).then(onBack, () => setFailed(true));
        },
      },
    ]);
  }

  return (
    <Screen
      background={colors.canvas}
      onBack={onBack}
      right={<RoundButton icon="trash" label={t('product.remove')} onPress={() => confirmRemove(product.name)} />}
      footer={(
        <>
          {failed && <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={[typography.note, styles.strong, { color: colors.danger }]}>{t('product.error')}</Text>}
          {/* An old label may no longer be true, so looking again comes first then. */}
          <Button label={t(old ? 'product.again' : 'product.result')} onPress={() => (old ? onLookAgain(id) : onResult(product))} />
          <Button variant="text" label={t(old ? 'product.result' : 'product.again')} onPress={() => (old ? onResult(product) : onLookAgain(id))} />
        </>
      )}
    >
      {/* Without a picture the tile only repeats the name below it. */}
      <View {...(pictured && { accessible: true, accessibilityRole: 'image', accessibilityLabel: t('product.photo', { name: product.name }) })} style={styles.product}>
        <Pack product={product} size={150} />
      </View>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.title, styles.center, { color: colors.text }]}>{product.name}</Text>
      {name === null ? (
        <Button label={t('product.rename')} variant="text" onPress={() => setName(product.name)} />
      ) : (
        <>
          <TextInput
            accessibilityLabel={t('product.nameLabel')}
            autoCapitalize="sentences"
            maxLength={40}
            returnKeyType="done"
            editable={!renaming}
            onSubmitEditing={() => void rename()}
            value={name}
            onChangeText={setName}
            style={[typography.body, styles.input, { backgroundColor: colors.paper, color: colors.text }]}
          />
          <View style={styles.shelves}>
            <Button label={t('common.cancel')} variant="text" disabled={renaming} onPress={() => setName(null)} />
            <Button label={t('product.saveName')} variant="soft" disabled={renaming || !name.trim()} onPress={() => void rename()} />
          </View>
        </>
      )}
      <Text style={[typography.body, styles.center, old && styles.strong, { color: colors.text }]}>
        {old ? t('product.old', { count: daysSince(product.checkedAt, now) }) : checkedText(product.checkedAt, now)}
      </Text>
      {!old && <Text style={[typography.note, styles.center, { color: colors.muted }]}>{t('product.reminder')}</Text>}
      <Answers product={product} client={client} onOpen={() => onResult(product)} />
      <View accessibilityRole="radiogroup" style={[styles.segments, { backgroundColor: colors.line }]}>
        {(['buy', 'avoid'] as const).map((shelf) => {
          const chosen = product.shelf === shelf;
          return (
            <Pressable
              key={shelf}
              accessibilityRole="radio"
              accessibilityLabel={t(`pantry.${shelf}`)}
              accessibilityState={{ checked: chosen }}
              onPress={() => { if (!chosen) void move(shelf); }}
              style={[styles.shelf, chosen && { backgroundColor: colors.paper }]}
            >
              <Text style={[typography.body, styles.strong, { color: chosen ? colors.text : colors.muted }]}>{t(`pantry.${shelf}`)}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={[styles.label, { backgroundColor: colors.paper }]}><Nutrition product={product} /></View>
      <View style={[styles.label, { backgroundColor: colors.paper }]}>
        <Label product={product} />
        {!product.complete && <Text style={[typography.note, styles.strong, { color: colors.text }]}>{t('product.unread')}</Text>}
      </View>
      <ShelfNotice client={client} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  product: { alignItems: 'center', marginBottom: spacing.md },
  fill: { flex: 1, gap: 1 },
  dimmed: { opacity: 0.6 },
  // The rows bring their own margin, so they reach out of the page's.
  answers: { marginHorizontal: -spacing.md, marginTop: spacing.md, marginBottom: spacing.xs },
  answer: { ...touchTarget, minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  center: { textAlign: 'center' },
  strong: { fontWeight: '700' },
  shelves: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.xs, marginVertical: spacing.sm },
  segments: { flexDirection: 'row', borderRadius: 14, padding: 3, marginVertical: spacing.sm },
  shelf: { ...touchTarget, flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 11, padding: spacing.xs },
  input: { ...touchTarget, borderRadius: 14, paddingHorizontal: spacing.md },
  label: { borderRadius: 16, paddingHorizontal: spacing.md, paddingBottom: spacing.md, gap: 4, marginTop: spacing.md },
});
