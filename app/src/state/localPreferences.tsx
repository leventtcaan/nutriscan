import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { deviceStorage } from './profileStorage';
import { getPantry } from '../features/pantry/pantry';
import { forgetEverything } from '../features/results/photo';
import { updateSession } from './session';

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
    void Promise.all([deviceStorage.hasAcceptedInformation(), deviceStorage.loadPerson()]).then(
      ([accepted, person]) => {
        if (!mounted) return;
        updateSession({ personName: person.name, selected: person.conditions });
        setStatus(accepted ? 'accepted' : 'pending');
      },
      () => {
        if (mounted) setStatus('error');
      },
    );
    return () => { mounted = false; };
  }, [attempt]);

  async function accept() {
    await deviceStorage.acceptInformation();
    setStatus('accepted');
  }

  async function erase() {
    setErasing(true);
    try {
      await deviceStorage.clearProfile();
      await getPantry().erase();
      forgetEverything();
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
