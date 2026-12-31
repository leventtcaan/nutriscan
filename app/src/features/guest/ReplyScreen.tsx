import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { useAskedConditions } from '../../state/people';
import { useSession } from '../../state/session';
import { typography, useTheme } from '../../theme';
import { evaluator, useEvaluations, worstFor } from '../pantry/evaluations';
import { getPantry, usePantry } from '../pantry/pantry';
import { isOld } from '../pantry/pantryStore';
import { answerFor, resultNotice } from '../results/resultsModel';
import { useWordVersion } from '../results/wordStore';
import { replyText } from './hostText';
import { Draft } from './VisitScreen';

/** For whoever sent the photo: the open result in words, with something from the user's own shelf instead. */
export function ReplyScreen({ client = api, onBack }: { client?: ApiClient; onBack: () => void }) {
  const { analysis, selected: now, personId, people, unread } = useSession();
  // About the person it was opened for: a guest can leave meanwhile, and someone else would take their place.
  const [{ id, selected }] = useState({ id: personId, selected: now });
  const gone = id !== null && !people.some((person) => person.id === id);
  const { products } = usePantry();
  const conditions = useAskedConditions();
  const answers = useEvaluations();
  const words = useWordVersion();
  const { colors } = useTheme();
  const shelf = useMemo(() => products.filter((product) => product.shelf === 'buy' && !isOld(product) && !product.name.startsWith(t('save.unnamed'))), [products]);

  useEffect(() => {
    void getPantry().load();
  }, []);
  useEffect(() => {
    evaluator.want(shelf, conditions, client);
  }, [client, conditions, shelf]);

  const start = useMemo(() => {
    if (!analysis) return '';
    const instead = shelf.filter((product) => worstFor({ conditions: selected }, evaluator.outcomes(product, conditions)) === 'NO_ISSUE_FOUND').map(({ name }) => name);
    return replyText({ analysis: answerFor(analysis, selected), unread, instead, notice: resultNotice(client, analysis).pinned });
    // `answers` changes when the shelf's results arrive, `words` when a word's meaning does; what holds them does not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis, answers, client, conditions, selected, shelf, unread, words]);

  if (gone) {
    return <Screen onBack={onBack}><Text accessibilityLiveRegion="polite" style={[typography.body, { color: colors.text }]}>{t('reply.gone')}</Text></Screen>;
  }
  return <Draft title={t('reply.title')} note={t('reply.note')} send={t('reply.send')} start={start} onBack={onBack} />;
}
