import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ApiClient } from '../../api/client';
import type { ConditionInfo } from '../../api/types';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { secureProfileStorage, type ProfileStorage } from '../../state/profileStorage';
import { getSession, updateSession, useSession } from '../../state/session';
import { spacing, typography, useTheme } from '../../theme';
import { ConditionListScreen } from '../conditions/ConditionListScreen';
import { reconcileSelection, toggleSelection } from './profileModel';

interface ProfileScreenProps {
  client?: ApiClient;
  storage?: ProfileStorage;
  onContinue: () => void;
}

interface ProfileLoad {
  ids: string[] | null;
  freshCatalog: ConditionInfo[] | null;
}

export function ProfileScreen({ client, storage = secureProfileStorage, onContinue }: ProfileScreenProps) {
  const { selected, catalog } = useSession();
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
    updateSession(freshCatalog ? { selected: next, catalog: freshCatalog } : { selected: next });

    // Only a fresh, non-empty list can confirm that a saved condition disappeared.
    if (freshCatalog && next.length !== current.ids.length) {
      current.ids = next;
      if (removed.length > 0) {
        setRemovedCount(removed.length);
      }
      void save(current, next);
    }
  }, [save]);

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
        ids = getSession().selected;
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
  }, [storage, reconcile]);

  const onLoaded = useCallback((conditions: ConditionInfo[]) => {
    if (profile.current && conditions.length > 0) {
      profile.current.freshCatalog = conditions;
      updateSession({ catalog: conditions });
      reconcile(profile.current);
    }
  }, [reconcile]);

  function onToggle(id: string) {
    const current = profile.current;
    if (current?.ids) {
      const ids = toggleSelection(current.ids, id);
      current.ids = ids;
      updateSession({ selected: reconcileSelection(ids, getSession().catalog).selected });
      void save(current, ids);
    }
  }

  const canContinue = ready && listUsable && selected.length > 0;

  return (
    <ConditionListScreen
      client={client}
      selectedIds={selected}
      onToggle={onToggle}
      onLoaded={onLoaded}
      onAvailabilityChange={setListUsable}
      fallbackConditions={catalog}
      selectionPending={!ready}
      footer={(
        <View testID="profile-action-bar" style={[styles.footer, { borderColor: colors.border }]}>
          {removedCount > 0 && (
            <Text accessibilityLiveRegion="polite" style={[styles.body, { color: colors.mutedText }]}>
              {t('profile.removed', { count: removedCount })}
            </Text>
          )}
          {storageError && (
            <Text accessibilityLiveRegion="polite" style={[styles.body, { color: colors.errorText }]}>
              {t(storageError)}
            </Text>
          )}
          <Button label={t('profile.continue', { count: selected.length })} disabled={!canContinue} onPress={onContinue} fullWidth />
          {ready && listUsable && selected.length === 0 && (
            <Text style={[styles.body, { color: colors.mutedText }]}>{t('profile.selectFirst')}</Text>
          )}
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  footer: { gap: spacing.xs, borderTopWidth: StyleSheet.hairlineWidth, padding: spacing.md,
    paddingHorizontal: spacing.lg, width: '100%', maxWidth: 640, alignSelf: 'center' },
  body: typography.body,
});
