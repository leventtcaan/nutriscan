import { useState } from 'react';
import { FlatList, Linking, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { OutcomeIcon } from '../../components/OutcomeIcon';
import { Screen } from '../../components/Screen';
import { t } from '../../i18n';
import { displayText } from '../../i18n/displayText';
import { useSession } from '../../state/session';
import { spacing, touchTarget, typography, useTheme } from '../../theme';
import { ShelfNotice } from '../pantry/ShelfNotice';
import { Pack } from '../pantry/Shelf';
import { conditionNames } from '../results/resultsModel';
import { sourceTitle, webUrl } from '../why/whyModel';
import { Clipping } from './Clipping';
import { useNotebook } from './useNotebook';

interface WordScreenProps {
  conditionId: string;
  /** The word's concept id. */
  word: string;
  client?: ApiClient;
  onBack: () => void;
  onProduct: (id: string) => void;
}

export function WordScreen({ conditionId, word: concept, client = api, onBack, onProduct }: WordScreenProps) {
  const { catalog } = useSession();
  const { pages, waiting, error, retry } = useNotebook(client);
  const { colors } = useTheme();
  const [linkError, setLinkError] = useState(false);
  const word = pages.find((page) => page.conditionId === conditionId)?.words.find((item) => item.concept === concept);

  if (!word) {
    return (
      <Screen onBack={onBack}>
        <Text accessibilityLiveRegion="polite" style={[typography.body, { color: colors.text }]}>{t(error ?? (waiting ? 'notebook.waiting' : 'notebook.missing'))}</Text>
        {error && <Button label={t('common.retry')} variant="text" onPress={retry} />}
      </Screen>
    );
  }
  const url = webUrl(word.source.url);
  const title = sourceTitle(word.source.document);
  const section = displayText(word.source.section);
  const source = (
    <>
      <Icon name="document" color={colors.text} />
      <View style={styles.fill}>
        <Text maxFontSizeMultiplier={1.45} style={[typography.heading, { color: colors.text }]}>{title}</Text>
        {section && <Text style={[typography.note, { color: colors.muted }]}>{section}</Text>}
      </View>
    </>
  );

  return (
    <Screen onBack={onBack} scroll={false}>
      <FlatList
        data={word.products}
        keyExtractor={({ id }) => id}
        contentContainerStyle={styles.content}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={item.name}
            onPress={() => onProduct(item.id)}
            style={({ pressed }) => [styles.product, { borderColor: colors.line }, pressed && styles.dimmed]}
          >
            <Pack product={item} height={72} />
            <Text maxFontSizeMultiplier={1.8} style={[typography.heading, styles.fill, { color: colors.text }]}>{item.name}</Text>
            <Icon name="forward" size={18} color={colors.text} />
          </Pressable>
        )}
        ListFooterComponent={<ShelfNotice client={client} />}
        ListHeaderComponent={(
          <>
            <View style={styles.clipping}><Clipping word={word} large /></View>
            <Text accessibilityRole="header" maxFontSizeMultiplier={1.7} style={[typography.title, { color: colors.text }]}>{word.name}</Text>
            <View accessible style={styles.outcome}>
              <OutcomeIcon outcome={word.outcome} size={24} />
              <Text style={[typography.body, styles.fill, { color: colors.text }]}>
                {t(word.traceOnly ? 'notebook.markedTrace' : 'notebook.marked', {
                  condition: conditionNames([conditionId], catalog)[0], outcome: t(`outcome.${word.outcome}`),
                })}
              </Text>
            </View>
            {word.spellings.length > 0 && (
              <Text style={[typography.body, styles.gap, { color: colors.muted }]}>{t('notebook.spellings', { words: word.spellings.map((item) => `“${item}”`).join(', ') })}</Text>
            )}
            {url ? (
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={title}
                accessibilityHint={section ?? undefined}
                onPress={() => { setLinkError(false); void Linking.openURL(url).catch(() => setLinkError(true)); }}
                style={({ pressed }) => [styles.source, { borderColor: colors.line }, pressed && styles.dimmed]}
              >
                {source}<Icon name="forward" size={18} color={colors.text} />
              </Pressable>
            ) : <View style={[styles.source, { borderColor: colors.line }]}>{source}</View>}
            {linkError && <Text accessibilityLiveRegion="polite" style={[typography.note, { color: colors.muted }]}>{t('why.sourceOpenError')}</Text>}
            <Text accessibilityRole="header" style={[typography.heading, styles.inPantry, { color: colors.text }]}>{t('notebook.inPantry')}</Text>
          </>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  gap: { marginTop: spacing.xs },
  dimmed: { opacity: 0.6 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  clipping: { marginTop: spacing.md, marginBottom: spacing.xl, transform: [{ rotate: '-1.5deg' }] },
  outcome: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: spacing.xs },
  source: { ...touchTarget, flexDirection: 'row', alignItems: 'center', gap: 14, borderTopWidth: 1, borderBottomWidth: 1, paddingVertical: 14, marginTop: spacing.md },
  inPantry: { marginTop: spacing.lg },
  product: { ...touchTarget, minHeight: 92, flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderBottomWidth: 1 },
});
