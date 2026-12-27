import { useEffect, useMemo } from 'react';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { t } from '../../i18n';
import { useAskedConditions } from '../../state/people';
import { useSession } from '../../state/session';
import { evaluator, useEvaluations, worstFor } from '../pantry/evaluations';
import { getPantry, usePantry } from '../pantry/pantry';
import { isOld } from '../pantry/pantryStore';
import { answerFor, resultNotice } from '../results/resultsModel';
import { replyText } from './hostText';
import { Draft } from './VisitScreen';

/** For whoever sent the photo: the open result in words, with something from the user's own shelf instead. */
export function ReplyScreen({ client = api, onBack }: { client?: ApiClient; onBack: () => void }) {
  const { analysis, selected, unread } = useSession();
  const { products } = usePantry();
  const conditions = useAskedConditions();
  const answers = useEvaluations();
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
    // `answers` changes when the shelf's results arrive; `evaluator` itself does not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis, answers, client, conditions, selected, shelf, unread]);

  return <Draft title={t('reply.title')} note={t('reply.note')} send={t('reply.send')} start={start} onBack={onBack} />;
}
