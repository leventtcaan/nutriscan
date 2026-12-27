import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Text } from '../../components/Text';
import type { ApiClient } from '../../api/client';
import type { ConditionInfo } from '../../api/types';
import { Button } from '../../components/Button';
import { hasTranslation, t } from '../../i18n';
import { personStorage, secureProfileStorage, type ProfileStorage } from '../../state/profileStorage';
import { getSession, setConditions, updateSession, useSession } from '../../state/session';
import { typography, useTheme } from '../../theme';
import { ConditionListScreen } from '../conditions/ConditionListScreen';
import { reconcileSelection, toggleSelection } from './profileModel';

interface ProfileScreenProps {
  client?: ApiClient;
  storage?: ProfileStorage;
  /** Whose conditions these are; without it the active person's. */
  personId?: string;
  onContinue: () => void;
  onBack?: () => void;
}

interface ProfileLoad {
  ids: string[] | null;
  freshCatalog: ConditionInfo[] | null;
}

export function ProfileScreen({ client, personId, storage: given, onContinue, onBack }: ProfileScreenProps) {
  const session = useSession();
  const { catalog } = session;
  const person = session.people.find(({ id }) => id === personId);
  const selected = person?.conditions ?? session.selected;
  const personName = person ? person.name : session.personName;
  const storage = useMemo(() => given ?? (personId ? personStorage(personId) : secureProfileStorage), [given, personId]);
  const show = useCallback((ids: string[]) => {
    if (personId) setConditions(personId, ids);
    else updateSession({ selected: ids });
  }, [personId]);
  const { colors } = useTheme();
  const profile = useRef<ProfileLoad | null>(null);
  const [ready, setReady] = useState(false);
  const [removedCount, setRemovedCount] = useState(0);
  const [listUsable, setListUsable] = useState(false);
  const [storageError, setStorageError] = useState<'profile.storageReadError' | 'profile.storageWriteError' | null>(null);

  const save = useCallback(async (current: ProfileLoad, ids: string[]) => {
    try {
      await storage.save(ids);
      if (profile.current === current && current.ids === ids) {
        setStorageError(null);
      }
    } catch {
      if (profile.current === current && current.ids === ids) {
        setStorageError('profile.storageWriteError');
      }
    }
  }, [storage]);

  const reconcile = useCallback((current: ProfileLoad) => {
    if (!current.ids) {
      return;
    }
    const { freshCatalog } = current;
    const knownCatalog = freshCatalog ?? getSession().catalog;
    // With no list at all there is nothing to reconcile against: keep the saved selection as it is.
    const { selected: next, removed } = knownCatalog.length > 0
      ? reconcileSelection(current.ids, knownCatalog)
      : { selected: [...new Set(current.ids)], removed: [] };
    if (freshCatalog) updateSession({ catalog: freshCatalog });
    show(next);

    // Only a fresh, non-empty list can confirm that a saved condition disappeared.
    if (freshCatalog && next.length !== current.ids.length) {
      current.ids = next;
      if (removed.length > 0) {
        setRemovedCount(removed.length);
      }
      void save(current, next);
    }
  }, [save, show]);

  useEffect(() => {
    const current: ProfileLoad = { ids: null, freshCatalog: null };
    profile.current = current;
    setReady(false);
    setRemovedCount(0);
    setStorageError(null);

    async function loadProfile() {
      let ids: string[];
      try {
        ids = await storage.load();
      } catch {
        if (profile.current !== current) {
          return;
        }
        const { people, selected: active } = getSession();
        ids = people.find(({ id }) => id === personId)?.conditions ?? active;
        setStorageError('profile.storageReadError');
      }
      if (profile.current === current) {
        current.ids = ids;
        reconcile(current);
        setReady(true);
      }
    }

    void loadProfile();
    return () => {
      profile.current = null;
    };
  }, [personId, storage, reconcile]);

  const onLoaded = useCallback((conditions: ConditionInfo[]) => {
    if (profile.current && conditions.length > 0) {
      profile.current.freshCatalog = conditions;
      updateSession({ catalog: conditions });
      reconcile(profile.current);
    }
  }, [reconcile]);

  const onToggle = useCallback((id: string) => {
    const current = profile.current;
    if (current?.ids) {
      const ids = toggleSelection(current.ids, id);
      current.ids = ids;
      show(reconcileSelection(ids, getSession().catalog).selected);
      void save(current, ids);
    }
  }, [save, show]);

  const canContinue = ready && listUsable && selected.length > 0;

  return (
    <ConditionListScreen
      title={personName ? t('profile.titleFor', { name: personName }) : t('profile.titleSelf')}
      onBack={onBack}
      client={client}
      selectedIds={selected}
      onToggle={onToggle}
      onLoaded={onLoaded}
      onAvailabilityChange={setListUsable}
      fallbackConditions={catalog}
      selectionPending={!ready}
      footer={(
        <>
          {selected.map((id) => `condition.note.${id}`).filter(hasTranslation).map((key) => (
            <Text key={key} style={[typography.note, { color: colors.text }]}>{t(key)}</Text>
          ))}
          {removedCount > 0 && (
            <Text accessibilityLiveRegion="polite" style={[typography.note, { color: colors.muted }]}>
              {t('profile.removed', { count: removedCount })}
            </Text>
          )}
          {storageError && (
            <Text accessibilityLiveRegion="polite" style={[typography.note, { color: colors.danger }]}>{t(storageError)}</Text>
          )}
          {ready && listUsable && selected.length === 0 && (
            <Text style={[typography.note, { color: colors.muted }]}>{t('profile.selectFirst')}</Text>
          )}
          <Button label={t('common.continue')} disabled={!canContinue} onPress={onContinue} />
        </>
      )}
    />
  );
}
