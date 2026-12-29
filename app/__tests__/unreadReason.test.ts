import type { ConditionResult } from '../src/api/types';
import { plainReason, shortReason } from '../src/features/results/outcomeExplanation';
import { t } from '../src/i18n';

const reason: ConditionResult['reasons'][number] = { rule_id: 'CEL-04', rule_type: 'default', outcome: 'UNVERIFIED', detail: 'x', source: { document: 'x' } };
const result = (ids: string[]): ConditionResult => ({
  condition_id: 'colyak', outcome: 'UNVERIFIED', outcome_label_tr: 'Doğrulanamadı', reasons: [reason], coverage: { active_rules: 5, note_tr: '' },
  open_questions: ids.length > 0 ? [{ kind: 'unread', mention_ids: ids, outcome: 'NOT_SUITABLE' }] : [],
});

it('does not say that no gluten is there while words were left unread', () => {
  expect(plainReason(result(['m1', 'm2']), reason, [])).toBe(t('reason.default.colyak.unread', { count: 2 }));
  expect(plainReason(result([]), reason, [])).toBe(t('reason.default.colyak'));
});

it('says that nothing was recognised instead of what is not in "the others", when there are no others', () => {
  const mention = (id: string, method: string) => ({ id, raw: 'qwrt', normalized: 'qwrt', kind: 'ingredient', match: { method } });
  const none = [mention('m1', 'unknown'), mention('m2', 'noise')] as never[];
  expect(plainReason(result(['m1']), reason, none)).toBe(t('reason.nothingKnown'));
  expect(shortReason(result(['m1']), none, (field) => field)).toBe(t('short.nothingKnown'));
  const one = [...none, mention('m3', 'exact')] as never[];
  expect(plainReason(result(['m1']), reason, one)).toBe(t('reason.default.colyak.unread', { count: 1 }));
});
