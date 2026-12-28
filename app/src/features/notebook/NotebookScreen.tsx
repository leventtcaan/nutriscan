import { useCallback, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { BottomBar, type Section } from '../../components/BottomBar';
import { Button } from '../../components/Button';
import { CardRow } from '../../components/Card';
import { Icon } from '../../components/Icon';
import { OutcomeIcon } from '../../components/OutcomeIcon';
import { Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { useSession } from '../../state/session';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { conditionNames } from '../results/resultsModel';
import { ShelfNotice } from '../pantry/ShelfNotice';
import type { NotebookWord } from './notebookModel';
import { useNotebook } from './useNotebook';

interface NotebookScreenProps {
  client?: ApiClient;
  onWord: (conditionId: string, concept: string) => void;
  onSection: (section: Section) => void;
  onScan: () => void;
}

/** Under which names the things this home avoids were met on its own labels. */
export function NotebookScreen({ client = api, onWord, onSection, onScan }: NotebookScreenProps) {
  const { catalog } = useSession();
  const { pages: all, waiting, error, retry } = useNotebook(client);
  // Rules about amounts cite no word, so their page would always be empty.
  const pages = all.filter(({ words }) => words.length > 0);
  const { colors } = useTheme();
  const [chosen, setChosen] = useState<string | null>(null);
  const page = pages.find(({ conditionId }) => conditionId === chosen) ?? pages[0];
  const names = conditionNames(pages.map(({ conditionId }) => conditionId), catalog);
  const conditionId = page?.conditionId;
  const count = page?.words.length ?? 0;

  const renderWord = useCallback(({ item, index }: { item: NotebookWord; index: number }) => {
    const where = item.products.length > 1 ? t('notebook.count', { count: item.products.length }) : item.products[0].name;
    return (
      <CardRow first={index === 0} last={index === count - 1}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={[item.name, item.traceOnly && t('notebook.trace'), where].filter(Boolean).join('. ')}
          onPress={() => { if (conditionId) onWord(conditionId, item.concept); }}
          style={({ pressed }) => [styles.word, pressed && styles.dimmed]}
        >
          <OutcomeIcon outcome={item.outcome} size={26} />
          <View style={styles.fill}>
            <Text maxFontSizeMultiplier={2} style={[typography.heading, { color: colors.text }]}>{item.name}</Text>
            <Text maxFontSizeMultiplier={2} style={[typography.note, { color: colors.muted }]}>
              {[item.traceOnly && t('notebook.trace'), where].filter(Boolean).join(t('results.separator'))}
            </Text>
          </View>
          <Icon name="forward" size={18} color={colors.muted} />
        </Pressable>
      </CardRow>
    );
  }, [colors.muted, colors.text, conditionId, count, onWord]);

  return (
    <Screen scroll={false} background={colors.canvas} bar={false} tabs={<BottomBar active="notebook" onSection={onSection} onScan={onScan} />}>
      <FlatList
        data={page?.words ?? []}
        keyExtractor={({ concept }) => concept}
        renderItem={renderWord}
        contentContainerStyle={styles.list}
        ListFooterComponent={page ? <ShelfNotice client={client} /> : null}
        ListHeaderComponent={(
          <>
            <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.largeTitle, styles.title, { color: colors.text }]}>{t('section.notebook')}</Text>
            {pages.length > 1 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t('notebook.conditions')} style={styles.tabs} contentContainerStyle={styles.tabsContent}>
                {pages.map((item, index) => {
                  const active = item === page;
                  return (
                    <Pressable
                      key={item.conditionId}
                      accessibilityRole="button"
                      accessibilityLabel={names[index]}
                      accessibilityState={{ selected: active }}
                      onPress={() => setChosen(item.conditionId)}
                      style={[styles.tab, { backgroundColor: active ? colors.text : colors.paper }]}
                    >
                      <Text style={[typography.body, styles.strong, { color: active ? colors.paper : colors.text }]}>{names[index]}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
            <Text accessibilityLiveRegion="polite" style={[typography.body, styles.note, { color: colors.muted }]}>
              {error ? t(error) : page ? t('notebook.seen', { count: page.words.length }) : t(waiting ? 'notebook.waiting' : 'notebook.empty')}
            </Text>
            {error && <Button label={t('common.retry')} variant="text" onPress={retry} />}
          </>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  strong: { fontWeight: '700' },
  dimmed: { opacity: 0.6 },
  fill: { flex: 1 },
  list: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingBottom: 44 },
  title: { paddingHorizontal: spacing.lg, paddingTop: 4 },
  tabs: { flexGrow: 0, marginTop: 10 },
  tabsContent: { gap: spacing.xs, paddingHorizontal: spacing.md },
  tab: { ...touchTarget, justifyContent: 'center', borderRadius: 22, paddingHorizontal: 16 },
  note: { paddingHorizontal: spacing.lg, marginTop: spacing.md, marginBottom: spacing.sm },
  word: { ...touchTarget, minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: spacing.sm },
});
