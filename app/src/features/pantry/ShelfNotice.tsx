import { StyleSheet } from 'react-native';
import { Text } from '../../components/Text';
import type { ApiClient } from '../../api/client';
import { spacing, typography, useTheme } from '../../theme';
import { resultNotice } from '../results/resultsModel';
import { evaluator, useEvaluations } from './evaluations';

/** Results worked out in the background need the same warning as the result screen: on trial rules, or only examples. */
export function ShelfNotice({ client }: { client: ApiClient }) {
  const { colors } = useTheme();
  useEvaluations();
  const { pinned } = resultNotice(client, { disclaimer: evaluator.disclaimer() });
  return pinned && <Text maxFontSizeMultiplier={1.6} style={[typography.note, styles.notice, { color: colors.muted }]}>{pinned}</Text>;
}

const styles = StyleSheet.create({ notice: { textAlign: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm } });
