import { StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { spacing, typography, useTheme } from '../../theme';
import { capitalize, nutrientLabel } from '../review/reviewModel';

interface ConfirmReadingProps {
  field: string;
  value: string;
  basis: 'per_100g' | 'per_100ml';
  onYes: () => void;
  onFix: () => void;
}

/** A misread number would change the result, so one read from the photo counts only after this question. */
export function ConfirmReading({ field, value, basis, onYes, onFix }: ConfirmReadingProps) {
  const { colors } = useTheme();
  const name = nutrientLabel(field, true);
  return (
    <View style={[styles.box, { backgroundColor: colors.soft }]}>
      <Text style={[typography.body, { color: colors.text }]}>{t(`confirm.${basis}`, { value, name })}</Text>
      <View style={styles.actions}>
        <View style={styles.action}>
          <Button variant="pill" label={t('confirm.yes')} accessibilityLabel={t('confirm.yesLabel', { value, name })} onPress={onYes} />
        </View>
        <View style={styles.action}>
          <Button variant="text" label={t('confirm.fix')} accessibilityLabel={t('confirm.fixLabel', { name: capitalize(name) })} onPress={onFix} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 18, padding: spacing.md, gap: spacing.sm, marginTop: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  action: { flexGrow: 1, flexBasis: 120 },
});
