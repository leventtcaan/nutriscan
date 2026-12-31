import { File, Paths } from 'expo-file-system';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { deviceStorage } from './profileStorage';
import { deviceFiles } from '../features/pantry/deviceFiles';
import { evaluator } from '../features/pantry/evaluations';
import { getPantry } from '../features/pantry/pantry';
import { forgetEverything } from '../features/results/photo';
import { forgetWords } from '../features/results/wordStore';
import { updateSession, useSession } from './session';
import { changeSettings, DEFAULTS } from './settings';
import { dropExpiredGuests, loadPeople } from './people';
import { eraseTrip, loadTrip } from './trip';

type Status = 'loading' | 'error' | 'previous' | 'pending' | 'accepted';
interface LocalPreferences {
  status: Status;
  erasing: boolean;
  retry: () => void;
  resolvePrevious: (keep: boolean) => Promise<void>;
  accept: () => Promise<void>;
  erase: () => Promise<void>;
}

const PreferencesContext = createContext<LocalPreferences | null>(null);

const installationMarker = () => new File(Paths.document, 'nutriscan.installed');

function markInstalled() {
  const marker = installationMarker();
  if (!marker.exists) marker.create();
}

export function LocalPreferencesProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [attempt, setAttempt] = useState(0);
  const [erasing, setErasing] = useState(false);
  const resolving = useRef(false);

  useEffect(() => {
    let mounted = true;
    setStatus('loading');
    async function load() {
      try {
        if (Platform.OS === 'ios' && !installationMarker().exists) {
          const hasPantry = deviceFiles.list().some((name) => /^pantry(?:\.next|\.previous)?\.json$/.test(name));
          // Keychain entries alone cannot distinguish an upgrade from a reinstall.
          if (!hasPantry && await deviceStorage.hasSavedPreferences()) {
            if (mounted) setStatus('previous');
            return;
          }
          if (!mounted) return;
          markInstalled();
        }
        const [accepted, , conditionNames] = await Promise.all([
          deviceStorage.hasAcceptedInformation(), loadPeople(), deviceStorage.loadNames(), loadTrip(),
        ]);
        if (!mounted) return;
        updateSession({ conditionNames });
        setStatus(accepted ? 'accepted' : 'pending');
      } catch {
        if (mounted) setStatus('error');
      }
    }
    void load();
    return () => { mounted = false; };
  }, [attempt]);

  const retry = () => setAttempt((current) => current + 1);

  async function resolvePrevious(keep: boolean) {
    if (resolving.current) return;
    resolving.current = true;
    setStatus('loading');
    try {
      if (!keep) {
        await deviceStorage.clearProfile();
        await deviceStorage.clearInformation();
      }
      markInstalled();
      retry();
    } catch {
      setStatus('error');
    } finally {
      resolving.current = false;
    }
  }

  const { catalog, people, conditionNames } = useSession();
  useEffect(() => {
    if (status !== 'accepted' || catalog.length === 0) return;
    const chosen = new Set(people.flatMap(({ conditions }) => conditions));
    const names = Object.fromEntries(catalog.filter(({ condition_id }) => chosen.has(condition_id)).map(({ condition_id, name_tr }) => [condition_id, name_tr]));
    if (JSON.stringify(names) === JSON.stringify(conditionNames)) return;
    updateSession({ conditionNames: names });
    deviceStorage.saveNames(names).catch(() => undefined);
  }, [catalog, conditionNames, people, status]);

  // Guests leave on time while the app is open, and when it comes back to the front.
  const nextEnd = Math.min(...people.flatMap(({ guest }) => guest?.until ?? []));
  useEffect(() => {
    if (!Number.isFinite(nextEnd)) return undefined;
    // Not caught up by a failed write: the next start or return to the app tries again.
    const check = () => { if (Date.now() >= nextEnd) dropExpiredGuests().catch(() => undefined); };
    check();
    // A timer cannot run longer than about 24 days; a visit is shorter.
    const timer = setTimeout(check, Math.max(0, nextEnd - Date.now()) + 50);
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') check(); });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [nextEnd]);

  async function accept() {
    await deviceStorage.acceptInformation();
    setStatus('accepted');
  }

  async function erase() {
    setErasing(true);
    forgetWords();
    try {
      await deviceStorage.clearProfile();
      await getPantry().erase();
      evaluator.forget();
      forgetEverything();
      await eraseTrip();
      await deviceStorage.clearInformation();
      // A screen may have asked for more words while the files were being cleared.
      forgetWords();
      changeSettings(DEFAULTS);
      setStatus('pending');
    } finally {
      setErasing(false);
    }
  }

  return (
    <PreferencesContext.Provider value={{ status, erasing, retry, resolvePrevious, accept, erase }}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function useLocalPreferences(): LocalPreferences {
  const preferences = useContext(PreferencesContext);
  if (!preferences) throw new Error('Local preferences require a provider.');
  return preferences;
}
