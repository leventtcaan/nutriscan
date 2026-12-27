import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { Avatar, displayName } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { RoundButton, Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { readyPeople, useAskedConditions } from '../../state/people';
import { useSession } from '../../state/session';
import { colors as palettes, fixed, spacing, touchTarget, typography, useTheme } from '../../theme';
import { evaluator, useEvaluations } from '../pantry/evaluations';
import { getPantry, usePantry } from '../pantry/pantry';
import { monthsSince } from '../pantry/pantryStore';
import { Pack } from '../pantry/Shelf';
import { conditionNames, resultNotice } from '../results/resultsModel';
import { buildList, hasAmount, isEmpty, type ListItem, listText, reasonLines, shortDate } from './shoppingList';
import { shareList } from './sharePicture';

// The paper is sent to someone else, so it looks the same whatever this phone's theme is.
const paper = palettes.light;

interface LinesProps {
  items: ListItem[];
  named: boolean;
  names: (id: string) => string;
}

function Lines({ items, named, names }: LinesProps) {
  return items.map((item) => {
    const { product, outcome, old } = item;
    return (
    <View key={product.id} style={styles.line}>
      <Pack product={product} height={62} />
      <View style={styles.fill}>
        <Text style={[typography.heading, { color: paper.text }]}>{product.name}</Text>
        <Text style={[typography.note, { color: paper.muted }]}>
          {[
            outcome ? t(`outcome.${outcome}`) : t('list.noAnswer'),
            old ? t('list.lookedMonths', { count: monthsSince(product.checkedAt) }) : t('list.lookedOn', { date: shortDate(product.checkedAt) }),
          ].join(t('results.separator'))}
        </Text>
        {reasonLines(item, named, names).map((line) => <Text key={line} style={[typography.note, { color: paper.text }]}>{line}</Text>)}
      </View>
    </View>
    );
  });
}

interface ListScreenProps {
  personId?: string;
  client?: ApiClient;
  onClose: () => void;
  onPantry: () => void;
}

export function ListScreen({ personId, client = api, onClose, onPantry }: ListScreenProps) {
  const session = useSession();
  const people = readyPeople(session);
  const [chosen, setChosen] = useState(personId ?? null);
  const person = people.find(({ id }) => id === chosen) ?? (people.length === 1 ? people[0] : undefined);
  const { products, status } = usePantry();
  useEvaluations();
  const conditions = useAskedConditions();
  const { colors } = useTheme();
  const [hidden, setHidden] = useState(false);
  const [failed, setFailed] = useState(false);
  const view = useRef<View>(null);
  const sending = useRef(false);
  const shelf = useMemo(() => products.filter((product) => product.shelf === 'buy'), [products]);

  useEffect(() => {
    void getPantry().load();
  }, []);
  useEffect(() => {
    evaluator.want(shelf, conditions, client);
  }, [client, conditions, shelf]);

  const list = person && buildList(shelf, person, (product) => evaluator.outcomes(product, conditions),
    (product, outcome) => evaluator.reasons(product, conditions, person.conditions, outcome));
  const names = (id: string) => conditionNames([id], session.catalog, session.conditionNames)[0];
  const named = !hidden;
  const waiting = shelf.some((product) => evaluator.isPending(product.id));
  const title = !person || hidden ? t('list.title') : person.name ? t('list.titleFor', { name: person.name }) : t('list.titleMine');
  const { pinned } = resultNotice(client, { disclaimer: evaluator.disclaimer() });
  const sendable = list && !isEmpty(list);

  async function send() {
    if (!list || sending.current) return;
    sending.current = true;
    setFailed(false);
    await shareList(view, listText(list, { title, notice: pinned, named, names })).catch(() => setFailed(true));
    sending.current = false;
  }

  return (
    <Screen
      scroll={false}
      background={colors.shelf.room}
      title={t('list.screen')}
      left={<RoundButton icon="close" label={t('common.close')} onPress={onClose} />}
      footer={sendable && (
        <>
          {waiting && <Text accessibilityLiveRegion="polite" style={[typography.note, styles.center, { color: colors.muted }]}>{t('list.waiting')}</Text>}
          {failed && <Text accessibilityLiveRegion="polite" style={[typography.note, styles.center, { color: colors.danger }]}>{t('list.error')}</Text>}
          <Button label={t('list.send')} disabled={waiting} onPress={() => void send()} />
          <Button variant="text" label={t(hidden ? 'list.showName' : 'list.hideName')} onPress={() => setHidden(!hidden)} />
        </>
      )}
    >
      {people.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t('list.whose')} style={styles.people} contentContainerStyle={styles.peopleContent}>
          {people.map((item) => {
            const active = item.id === person?.id;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={displayName(item)}
                accessibilityState={{ selected: active }}
                onPress={() => setChosen(item.id)}
                style={[styles.chip, { backgroundColor: active ? colors.text : colors.paper }]}
              >
                <Avatar person={item} size={30} />
                <Text style={[typography.body, styles.strong, { color: active ? colors.paper : colors.text }]}>{displayName(item)}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      <ScrollView contentContainerStyle={styles.content}>
        {!person && <Text accessibilityRole="header" style={[typography.title, styles.message, { color: colors.text }]}>{t('list.whose')}</Text>}
        {person && status === 'ready' && list && isEmpty(list) && (
          <View style={styles.message}>
            <Text accessibilityRole="header" style={[typography.title, styles.center, { color: colors.text }]}>{t('list.empty')}</Text>
            <Text style={[typography.body, styles.center, { color: colors.muted }]}>
              {list.leftOut > 0 ? t('list.leftOut', { count: list.leftOut }) : t('list.emptyBody')}
            </Text>
            <Button variant="text" label={t('list.toPantry')} onPress={onPantry} />
          </View>
        )}
        {list && sendable && (
          <>
            <View ref={view} collapsable={false} testID="list-paper" style={styles.paper}>
              <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={styles.title}>{title}</Text>
              <Lines items={list.buy} named={named} names={names} />
              {list.careful.length > 0 && <Text style={[styles.group, styles.careful]}>{t('list.careful')}</Text>}
              <Lines items={list.careful} named={named} names={names} />
              {list.check.length > 0 && <Text style={[styles.group, styles.check]}>{t('list.check')}</Text>}
              <Lines items={list.check} named={named} names={names} />
              {hasAmount(list) && <Text style={[typography.note, styles.reminder, { color: paper.muted }]}>{t('results.limitNote')}</Text>}
              <Text style={[typography.note, styles.reminder, { color: paper.text }]}>{t('list.reminder')}</Text>
              {pinned && <Text style={[typography.note, { color: paper.muted }]}>{pinned}</Text>}
              <Text style={[typography.note, { color: paper.muted }]}>{`NutriScan${t('results.separator')}${shortDate(Date.now())}`}</Text>
            </View>
            {list.leftOut > 0 && <Text style={[typography.note, styles.center, { color: colors.text }]}>{t('list.leftOut', { count: list.leftOut })}</Text>}
            {!hidden && person?.name && <Text style={[typography.note, styles.center, { color: colors.muted }]}>{t('list.privacy')}</Text>}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  strong: { fontWeight: '700' },
  center: { textAlign: 'center' },
  people: { flexGrow: 0 },
  peopleContent: { gap: spacing.xs, paddingHorizontal: spacing.lg, paddingVertical: spacing.xs },
  chip: { ...touchTarget, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: 22, paddingLeft: 7, paddingRight: 14 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: spacing.lg, gap: spacing.sm },
  message: { textAlign: 'center', marginTop: 70, gap: spacing.xs },
  paper: { backgroundColor: fixed.white, borderRadius: 6, padding: spacing.lg, gap: 4 },
  title: { ...typography.handwriting, fontSize: 32, lineHeight: 44, color: fixed.ink, marginBottom: spacing.xs },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 82, borderBottomWidth: 1, borderColor: '#C9C3B4' },
  group: { ...typography.handwriting, fontSize: 20, lineHeight: 28, alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 4, borderRadius: 3, marginTop: spacing.md, overflow: 'hidden' },
  careful: { backgroundColor: fixed.yellow, color: fixed.ink },
  check: { backgroundColor: '#C4301C', color: fixed.white },
  reminder: { marginTop: spacing.md, fontWeight: '700' },
});
