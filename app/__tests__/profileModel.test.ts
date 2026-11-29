import { reconcileSelection, toggleSelection } from '../src/features/profile/profileModel';
import fixture from '../src/api/mock/conditions.json';
import type { ConditionInfo } from '../src/api/types';

const conditions = fixture.conditions as ConditionInfo[];

describe('profile selection (07 §3 Profil)', () => {
  it('keeps saved ids that are still offered, in the saved order', () => {
    const { selected, removed } = reconcileSelection(['hipertansiyon', 'colyak'], conditions);
    expect(selected).toEqual(['hipertansiyon', 'colyak']);
    expect(removed).toEqual([]);
  });

  it('drops saved ids the API no longer lists and reports them', () => {
    const { selected, removed } = reconcileSelection(['colyak', 'eski_durum'], conditions);
    expect(selected).toEqual(['colyak']);
    expect(removed).toEqual(['eski_durum']);
  });

  it('drops duplicates in storage', () => {
    expect(reconcileSelection(['colyak', 'colyak'], conditions).selected).toEqual(['colyak']);
  });

  it('toggling adds at the end and removes in place', () => {
    expect(toggleSelection(['colyak'], 'diyabet')).toEqual(['colyak', 'diyabet']);
    expect(toggleSelection(['colyak', 'diyabet', 'hipertansiyon'], 'diyabet')).toEqual(['colyak', 'hipertansiyon']);
  });

  it('does not mutate its input', () => {
    const input = ['colyak'];
    toggleSelection(input, 'diyabet');
    expect(input).toEqual(['colyak']);
  });
});
