import { useCallback, useMemo } from 'react';
import { Pressable, SectionList, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { displayName } from '../../components/Avatar';
import { BottomBar, type Section } from '../../components/BottomBar';
import { Button } from '../../components/Button';
import { CardRow } from '../../components/Card';
import { Icon } from '../../components/Icon';
import { OutcomeIcon } from '../../components/OutcomeIcon';
import { Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { readyPeople } from '../../state/people';
import { useSession } from '../../state/session';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { conditionNames } from '../results/resultsModel';
import { ShelfNotice } from '../pantry/ShelfNotice';
import { OUTCOME_SEVERITY } from '../results/outcomeExplanation';
import { capitalize } from '../review/reviewModel';
import type { NotebookWord } from './notebookModel';
import { useNotebook } from './useNotebook';

interface NotebookScreenProps {
  client?: ApiClient;
  onWord: (conditionId: string, concept: string) => void;
  onSection: (section: Section) => void;
  onScan: () => void;
}

/** Under which names the things this home avoids were met on its own labels, one group for each condition. */
export function NotebookScreen({ client = api, onWord, onSection, onScan }: NotebookScreenProps) {
  const session = useSession();
  const { pages, waiting, error, retry } = useNotebook(client);
  const { colors } = useTheme();
  const sections = useMemo(() => {
    const people = readyPeople(session);
    return pages
      // Rules about amounts cite no word, so their group would always be empty.
      .filter(({ words }) => words.length > 0)
      .map(({ conditionId, words }) => ({
        conditionId,
        title: conditionNames([conditionId], session.catalog)[0],
        who: people.length > 1 ? people.filter(({ conditions }) => conditions.includes(conditionId)).map(displayName).join(', ') : null,
        data: words,
      }))
      .sort((a, b) => Math.min(...a.data.map(({ outcome }) => OUTCOME_SEVERITY[outcome])) - Math.min(...b.data.map(({ outcome }) => OUTCOME_SEVERITY[outcome])));
  }, [pages, session.catalog, session.people]);

  const renderWord = useCallback(({ item, index, section }: { item: NotebookWord; index: number; section: { conditionId: string; data: readonly NotebookWord[] } }) => {
    const where = item.products.length > 1 ? t('notebook.count', { count: item.products.length }) : item.products[0].name;
    return (
      <CardRow first={index === 0} last={index === section.data.length - 1}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={[item.name, item.traceOnly && t('notebook.trace'), where].filter(Boolean).join('. ')}
          onPress={() => onWord(section.conditionId, item.concept)}
          style={({ pressed }) => [styles.word, pressed && styles.dimmed]}
        >
          <OutcomeIcon outcome={item.outcome} size={26} />
          <View style={styles.fill}>
            <Text maxFontSizeMultiplier={2} style={[typography.heading, { color: colors.text }]}>{capitalize(item.name)}</Text>
            <Text maxFontSizeMultiplier={2} numberOfLines={2} style={[typography.note, { color: colors.muted }]}>
              {[item.traceOnly && t('notebook.trace'), where].filter(Boolean).join(t('results.separator'))}
            </Text>
          </View>
          <Icon name="forward" size={18} color={colors.muted} />
        </Pressable>
      </CardRow>
    );
  }, [colors.muted, colors.text, onWord]);
  const renderHead = useCallback(({ section: { title, who } }: { section: { title: string; who: string | null } }) => (
    <View style={styles.head}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.section, { color: colors.text }]}>{title}</Text>
      {who && <Text maxFontSizeMultiplier={1.7} style={[typography.note, { color: colors.muted }]}>{who}</Text>}
    </View>
  ), [colors.muted, colors.text]);
  const filled = sections.length > 0;

  return (
    <Screen scroll={false} background={colors.canvas} bar={false} tabs={<BottomBar active="notebook" onSection={onSection} onScan={onScan} />}>
      <SectionList
        sections={sections}
        keyExtractor={({ concept }) => concept}
        renderItem={renderWord}
        renderSectionHeader={renderHead}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
        ListFooterComponent={filled ? <ShelfNotice client={client} /> : null}
        ListHeaderComponent={(
          <>
            <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.largeTitle, styles.title, { color: colors.text }]}>{t('section.notebook')}</Text>
            <Text accessibilityLiveRegion="polite" style={[typography.body, styles.note, { color: colors.muted }]}>
              {t(error ?? (filled ? 'notebook.seen' : waiting ? 'notebook.waiting' : 'notebook.empty'))}
            </Text>
            {error && <Button label={t('common.retry')} variant="text" onPress={retry} />}
            {!error && !filled && !waiting && <View style={styles.first}><Button icon="scan" label={t('pantry.scan')} onPress={onScan} /></View>}
          </>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  dimmed: { opacity: 0.6 },
  fill: { flex: 1 },
  list: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingBottom: 44 },
  title: { paddingHorizontal: spacing.lg, paddingTop: 4 },
  head: { paddingHorizontal: spacing.lg, marginTop: spacing.lg, marginBottom: 10 },
  first: { paddingHorizontal: spacing.lg, marginTop: spacing.md },
  note: { paddingHorizontal: spacing.lg, marginTop: spacing.xs },
  word: { ...touchTarget, minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: spacing.sm },
});
