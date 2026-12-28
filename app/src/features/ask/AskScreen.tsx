import { useState } from 'react';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { useSession } from '../../state/session';
import { typography } from '../../theme';
import { Draft } from '../guest/VisitScreen';
import { answerFor } from '../results/resultsModel';
import { canAsk, producerMessage } from './askText';

/** "Doğrulanamadı" turned into something to do: the questions only the producer can answer, ready to send. */
export function AskScreen({ onBack }: { onBack: () => void }) {
  const { analysis, selected, stored } = useSession();
  // The draft belongs to the result it was opened from.
  const [{ results, mentions }] = useState(() => (analysis ? answerFor(analysis, selected) : { results: [], mentions: [] }));
  if (!results.some(canAsk)) {
    return <Screen onBack={onBack}><Text accessibilityLiveRegion="polite" style={typography.body}>{t('why.missing')}</Text></Screen>;
  }
  return (
    <Draft
      title={t('ask.title')}
      note={t('ask.note')}
      after={t('ask.after')}
      send={t('ask.send')}
      start={producerMessage(results, mentions, stored?.name ?? null)}
      onBack={onBack}
    />
  );
}
