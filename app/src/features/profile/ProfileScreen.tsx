import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Text } from '../../components/Text';
import type { ApiClient } from '../../api/client';
import type { ConditionInfo } from '../../api/types';
import { Button } from '../../components/Button';
import { hasTranslation, t } from '../../i18n';
import { personStorage, secureProfileStorage, type ProfileStorage } from '../../state/profileStorage';
import { getSession, setConditions, updateSession, useSession } from '../../state/session';
import { typography, useTheme } from '../../theme';
import { bundledConditions } from '../conditions/bundledConditions';
import { ConditionListScreen } from '../conditions/ConditionListScreen';
import { reconcileSelection, toggleSelection } from './profileModel';

interface ProfileScreenProps {
  client?: ApiClient;
  storage?: ProfileStorage;
  /** Whose conditions these are; without it the active person's. */
  personId?: string;
  /** The second question of the first launch. */
  setup?: boolean;
  onContinue: () => void;
  onBack?: () => void;
}

export function ProfileScreen({ client, personId, storage: given, setup = false, onContinue, onBack }: ProfileScreenProps) {
  const session = useSession();
  const { catalog } = session;
  const person = session.people.find(({ id }) => id === personId);
  const personName = person ? person.name : session.personName;
  const storage = useMemo(() => given ?? (personId ? personStorage(personId) : secureProfileStorage), [given, personId]);
  const show = useCallback((ids: string[]) => {
    if (personId) setConditions(personId, ids);
    else updateSession({ selected: ids });
  }, [personId]);
  const { colors } = useTheme();
  const mounted = useRef(false);
  const working = useRef(false);
  const [draft, setDraft] = useState<string[] | null>(null);
  const [freshCatalog, setFreshCatalog] = useState<ConditionInfo[] | null>(null);
  const [listUsable, setListUsable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [storageError, setStorageError] = useState<'profile.storageReadError' | 'profile.storageWriteError' | null>(null);

  useEffect(() => {
    let active = true;
    mounted.current = true;
    setDraft(null);
    setStorageError(null);

    async function loadProfile() {
      try {
        const ids = await storage.load();
        if (active) {
          show(ids);
          setDraft(ids);
        }
      } catch {
        if (!active) return;
        const { people, selected } = getSession();
        setDraft(people.find(({ id }) => id === personId)?.conditions ?? selected);
        setStorageError('profile.storageReadError');
      }
    }

    void loadProfile();
    return () => {
      active = false;
      mounted.current = false;
    };
  }, [personId, storage, show]);

  const onLoaded = useCallback((conditions: ConditionInfo[]) => {
    if (conditions.length > 0) {
      setFreshCatalog(conditions);
      updateSession({ catalog: conditions });
    }
  }, []);

  const onToggle = useCallback((id: string) => {
    if (!working.current) setDraft((ids) => ids && toggleSelection(ids, id));
  }, []);

  const { selected, removed } = freshCatalog
    ? reconcileSelection(draft ?? [], freshCatalog)
    : { selected: draft ?? [], removed: [] };
  const fallback = catalog.length > 0 ? catalog : bundledConditions;
  const hasSelection = (freshCatalog ?? fallback).some(({ condition_id }) => selected.includes(condition_id));
  const canContinue = draft !== null && listUsable && hasSelection && !saving;

  async function saveAndContinue() {
    if (!canContinue || working.current) return;
    working.current = true;
    setSaving(true);
    setStorageError(null);
    try {
      await storage.save(selected);
    } catch {
      if (mounted.current) setStorageError('profile.storageWriteError');
      return;
    } finally {
      working.current = false;
      if (mounted.current) setSaving(false);
    }
    show(selected);
    if (mounted.current) onContinue();
  }

  return (
    <ConditionListScreen
      title={personName ? t('profile.titleFor', { name: personName }) : t('profile.titleSelf')}
      progress={setup ? 1 : undefined}
      onBack={onBack}
      backDisabled={saving}
      client={client}
      selectedIds={selected}
      onToggle={onToggle}
      onLoaded={onLoaded}
      onAvailabilityChange={setListUsable}
      fallbackConditions={fallback}
      selectionPending={draft === null || saving}
      footer={(
        <>
          {selected.map((id) => `condition.note.${id}`).filter(hasTranslation).map((key) => (
            <Text key={key} style={[typography.note, { color: colors.text }]}>{t(key)}</Text>
          ))}
          {removed.length > 0 && (
            <Text accessibilityLiveRegion="polite" style={[typography.note, { color: colors.muted }]}>
              {t('profile.removed', { count: removed.length })}
            </Text>
          )}
          {storageError && (
            <Text accessibilityLiveRegion="polite" style={[typography.note, { color: colors.danger }]}>{t(storageError)}</Text>
          )}
          {draft !== null && listUsable && !hasSelection && (
            <Text style={[typography.note, { color: colors.muted }]}>{t('profile.selectFirst')}</Text>
          )}
          <Button label={t('common.continue')} disabled={!canContinue} onPress={() => void saveAndContinue()} />
        </>
      )}
    />
  );
}
