import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { deviceStorage } from './profileStorage';
import { evaluator } from '../features/pantry/evaluations';
import { getPantry } from '../features/pantry/pantry';
import { forgetEverything } from '../features/results/photo';
import { updateSession, useSession } from './session';
import { loadPeople } from './people';
import { loadTrip, tripStored } from './trip';

type Status = 'loading' | 'error' | 'pending' | 'accepted';
interface LocalPreferences {
  status: Status;
  erasing: boolean;
  retry: () => void;
  accept: () => Promise<void>;
  erase: () => Promise<void>;
}

const PreferencesContext = createContext<LocalPreferences | null>(null);

export function LocalPreferencesProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [attempt, setAttempt] = useState(0);
  const [erasing, setErasing] = useState(false);

  useEffect(() => {
    let mounted = true;
    setStatus('loading');
    void Promise.all([deviceStorage.hasAcceptedInformation(), loadPeople(), deviceStorage.loadNames(), loadTrip()]).then(
      ([accepted, , conditionNames]) => {
        if (!mounted) return;
        updateSession({ conditionNames });
        setStatus(accepted ? 'accepted' : 'pending');
      },
      () => {
        if (mounted) setStatus('error');
      },
    );
    return () => { mounted = false; };
  }, [attempt]);

  const { catalog, people, conditionNames } = useSession();
  useEffect(() => {
    if (status !== 'accepted' || catalog.length === 0) return;
    const chosen = new Set(people.flatMap(({ conditions }) => conditions));
    const names = Object.fromEntries(catalog.filter(({ condition_id }) => chosen.has(condition_id)).map(({ condition_id, name_tr }) => [condition_id, name_tr]));
    if (JSON.stringify(names) === JSON.stringify(conditionNames)) return;
    updateSession({ conditionNames: names });
    deviceStorage.saveNames(names).catch(() => undefined);
  }, [catalog, conditionNames, people, status]);

  async function accept() {
    await deviceStorage.acceptInformation();
    setStatus('accepted');
  }

  async function erase() {
    setErasing(true);
    try {
      await deviceStorage.clearProfile();
      await getPantry().erase();
      evaluator.forget();
      forgetEverything();
      await tripStored();
      await deviceStorage.clearInformation();
      setStatus('pending');
    } finally {
      setErasing(false);
    }
  }

  return (
    <PreferencesContext.Provider value={{ status, erasing, retry: () => setAttempt((current) => current + 1), accept, erase }}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function useLocalPreferences(): LocalPreferences {
  const preferences = useContext(PreferencesContext);
  if (!preferences) throw new Error('Local preferences require a provider.');
  return preferences;
}
