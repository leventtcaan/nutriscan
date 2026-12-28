import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { api } from '../../api';
import type { ApiClient } from '../../api/client';
import { getSession, updateSession } from '../../state/session';
import { dropYesterday, useTrip } from '../../state/trip';
import { getPantry, usePantry } from '../pantry/pantry';
import type { Product } from '../pantry/pantryStore';
import { type Entry, entriesOf } from './history';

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
  return { entries: useMemo(() => entriesOf(looked, products), [looked, products]), status, now };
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
