import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { useAskedConditions } from '../../state/people';
import { getSession, updateSession } from '../../state/session';
import { dropYesterday, useTrip } from '../../state/trip';
import { useEvaluations } from '../pantry/evaluations';
import { getPantry, usePantry } from '../pantry/pantry';
import type { Product } from '../pantry/pantryStore';
import { type Entry, entriesOf, named } from './history';

/** Everything looked at, and what day it is: at midnight the headings move on and unkept products leave. */
export function useEntries(): { entries: Entry[]; status: 'loading' | 'ready' | 'error'; now: number } {
  const looked = useTrip();
  const { products, status } = usePantry();
  const [now, setNow] = useState(Date.now);
  useEffect(() => { void getPantry().load(); }, []);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function check() {
      clearTimeout(timer);
      dropYesterday();
      setNow(Date.now());
      timer = setTimeout(check, new Date().setHours(24, 0, 0, 0) - Date.now());
    }
    check();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') check(); });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);
  const conditions = useAskedConditions();
  const answers = useEvaluations();
  const base = useMemo(() => entriesOf(looked, products), [looked, products]);
  // The names get better with the answers, which the evaluator hands out. Each answer runs this, but only a new name
  // makes a new list: the screens ask for the answers of a new list, and that would never end.
  const before = useRef<Entry[]>([]);
  const entries = useMemo(() => {
    const next = base.map((entry) => named(entry, conditions));
    const same = next.length === before.current.length && next.every((entry, index) => entry === before.current[index]);
    if (!same) before.current = next;
    return before.current;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, base, conditions]);
  return { entries, status, now };
}

/** Favourites from the history and from the products kept with a name. */
export function useFavourites(): Product[] {
  const looked = useTrip();
  const { products } = usePantry();
  return useMemo(() => entriesOf(looked, products).filter(({ favourite }) => favourite).map(({ product }) => product), [looked, products]);
}

/** Names for the conditions. A scan works without them, so a failure stays silent and the next screen tries again. */
export function useCatalogNames(client: ApiClient = api): void {
  useEffect(() => {
    if (getSession().catalog.length > 0) return;
    client.listConditions().then(({ conditions }) => updateSession({ catalog: conditions }), () => undefined);
  }, [client]);
}
