import { useCallback, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from '../../components/Text';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { BottomBar, type Section } from '../../components/BottomBar';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { useSession } from '../../state/session';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { conditionNames } from '../results/resultsModel';
import { ShelfNotice } from '../pantry/ShelfNotice';
import { Clipping } from './Clipping';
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
  const columns = useWindowDimensions().fontScale > 1.4 ? 1 : 2;
  const [chosen, setChosen] = useState<string | null>(null);
  const page = pages.find(({ conditionId }) => conditionId === chosen) ?? pages[0];
  const names = conditionNames(pages.map(({ conditionId }) => conditionId), catalog);
  const conditionId = page?.conditionId;

  const renderWord = useCallback(({ item, index }: { item: NotebookWord; index: number }) => {
    const where = item.products.length > 1 ? t('notebook.count', { count: item.products.length }) : item.products[0].name;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[item.name, item.traceOnly && t('notebook.trace'), where].filter(Boolean).join('. ')}
        onPress={() => { if (conditionId) onWord(conditionId, item.concept); }}
        style={({ pressed }) => [styles.word, columns > 1 && styles.half, pressed && styles.dimmed]}
      >
        <View style={{ transform: [{ rotate: `${[-1.6, 1.2, -0.8, 1.7][index % 4]}deg` }] }}><Clipping word={item} /></View>
        <Text maxFontSizeMultiplier={columns > 1 ? 1.4 : 2} style={[typography.note, styles.where, { color: colors.muted }]}>
          {[item.traceOnly && t('notebook.trace'), where].filter(Boolean).join(t('results.separator'))}
        </Text>
      </Pressable>
    );
  }, [colors.muted, columns, conditionId, onWord]);

  return (
    <Screen scroll={false} bar={false} footer={<BottomBar active="notebook" onSection={onSection} onScan={onScan} />}>
      <FlatList
        key={columns}
        numColumns={columns}
        columnWrapperStyle={columns > 1 ? styles.columns : undefined}
        data={page?.words ?? []}
        keyExtractor={({ concept }) => concept}
        renderItem={renderWord}
        contentContainerStyle={styles.list}
        ListFooterComponent={page ? <ShelfNotice client={client} /> : null}
        ListHeaderComponent={(
          <>
            <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[styles.title, { color: colors.text }]}>{t('section.notebook')}</Text>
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
                      style={[styles.tab, { backgroundColor: active ? colors.text : colors.soft }]}
                    >
                      <Text style={[typography.body, styles.strong, { color: active ? colors.paper : colors.text }]}>{names[index]}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
            <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.7} style={[typography.handwriting, styles.note, { color: colors.accent }]}>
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
  list: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: 26 },
  columns: { gap: spacing.md },
  title: { fontSize: 38, lineHeight: 44, fontWeight: '800', letterSpacing: -0.6, paddingTop: 4 },
  tabs: { flexGrow: 0, marginHorizontal: -spacing.lg, marginTop: 10 },
  tabsContent: { gap: spacing.xs, paddingHorizontal: spacing.lg },
  tab: { ...touchTarget, justifyContent: 'center', borderRadius: 22, paddingHorizontal: 14 },
  note: { fontSize: 24, lineHeight: 34, marginTop: spacing.md },
  word: { ...touchTarget, flexShrink: 1 },
  half: { width: '48%' },
  where: { textAlign: 'center', marginTop: spacing.xs },
});
