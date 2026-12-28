import { useEffect, useMemo } from 'react';
import type { ApiClient } from '../../api/client';
import { useAskedConditions } from '../../state/people';
import { evaluator, useEvaluations } from '../pantry/evaluations';
import { getPantry, usePantry } from '../pantry/pantry';
import { tripProduct } from '../pantry/tripProduct';
import { useTrip } from '../../state/trip';
import { buildNotebook } from './notebookModel';

/** Kept products and the ones looked at today. Asks for the labels that have no answer yet; the pages fill as the answers come. */
export function useNotebook(client: ApiClient) {
  const { products: kept, status } = usePantry();
  const looked = useTrip();
  const products = useMemo(() => [...looked.map(tripProduct), ...kept], [kept, looked]);
  const conditions = useAskedConditions();
  const answers = useEvaluations();

  useEffect(() => {
    void getPantry().load();
  }, []);
  useEffect(() => {
    evaluator.want(products, conditions, client);
  }, [client, conditions, products]);

  const pages = useMemo(
    () => buildNotebook(products, conditions, (product) => evaluator.words(product, conditions)),
    // `answers` changes with every new answer; `evaluator` reads it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [answers, conditions, products],
  );
  const error: 'pantry.loadError' | 'notebook.connectionError' | null = status === 'error' ? 'pantry.loadError'
    : products.some((product) => evaluator.isUnavailable(product, conditions)) ? 'notebook.connectionError' : null;
  return {
    pages,
    waiting: status === 'loading' || products.some(({ id }) => evaluator.isPending(id)),
    error,
    retry: () => {
      void getPantry().load();
      evaluator.want(products, conditions, client);
      evaluator.retry();
    },
  };
}
