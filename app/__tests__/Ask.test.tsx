import { fireEvent, render, screen } from '@testing-library/react-native';
import conditionsFixture from '../src/api/mock/conditions.json';
import type { AnalysisResponse, ConditionResult, Outcome } from '../src/api/types';
import { AskScreen } from '../src/features/ask/AskScreen';
import { canAsk, openLines, producerMessage } from '../src/features/ask/askText';
import { WhyScreen } from '../src/features/why/WhyScreen';
import { t } from '../src/i18n';
import { findForbidden } from '../src/i18n/forbidden';
import tr from '../src/i18n/tr.json';
import { resetSession, updateSession } from '../src/state/session';

const mention = (id: string, raw: string): AnalysisResponse['mentions'][number] => ({ id, raw, normalized: raw, kind: 'ingredient', parent_id: null, match: { method: 'unknown' } });
const mentions = [mention('m1', 'vanilin'), mention('m2', 'min. %28'), mention('m3', 'maya özütü')];

const result = (condition_id: string, outcome: Outcome = 'UNVERIFIED', open_questions: ConditionResult['open_questions'] = [], active_rules = 4): ConditionResult => ({
  condition_id, outcome, outcome_label_tr: 'Doğrulanamadı', open_questions,
  reasons: [{ rule_id: 'X-1', rule_type: 'default', outcome, detail: 'x', source: { document: 'x' } }],
  coverage: { active_rules, note_tr: 'x' },
});
const claim = { kind: 'claim', text: 'glutensiz', outcome: 'NO_ISSUE_FOUND', also_unread: false } as const;
const unread = (...mention_ids: string[]) => ({ kind: 'unread', mention_ids, outcome: 'NOT_SUITABLE' } as const);

describe('what would settle a "Doğrulanamadı"', () => {
  it('says what the engine worked out, in everyday words', () => {
    expect(openLines(result('colyak', 'UNVERIFIED', [claim]), mentions)).toEqual([t('ask.claim', { claim: 'glutensiz' })]);
    const both = openLines(result('colyak', 'UNVERIFIED', [unread('m1', 'm2', 'm3'), { ...claim, also_unread: true }]), mentions);
    expect(both).toHaveLength(2);
    expect(both[0]).toContain('“vanilin” ve “maya özütü”');
    expect(both[0]).toContain('Uygun değil');
    expect(both[1]).toBe(t('ask.claimToo', { claim: 'glutensiz' }));
  });

  it('asks nobody about an amount, a settled result, or a condition without rules', () => {
    expect(canAsk(result('hipertansiyon'))).toBe(false);
    expect(canAsk(result('colyak', 'NOT_SUITABLE'))).toBe(false);
    expect(canAsk(result('colyak', 'UNVERIFIED', [], 0))).toBe(false);
    expect(canAsk(result('sut_alerjisi'))).toBe(true);
  });

  it('writes the question about foods, never about the person or the condition', () => {
    const text = producerMessage([result('colyak', 'UNVERIFIED', [unread('m1')]), result('sut_alerjisi'), result('hipertansiyon')], mentions, 'Kakaolu gofret');
    expect(text).toBe([
      'Merhaba, Kakaolu gofret hakkında yazılı bilgi almak istiyorum:',
      '1. İçinde gluten (buğday, arpa, çavdar, yulaf) ya da süt ya da süt ürünü var mı?',
      '2. Etikette “vanilin” yazıyor. Bu neyden yapılıyor?',
      '3. Üretim sırasında bunlar ürüne bulaşabilir mi?',
      'Parti numarası: (paketteki numara). Teşekkür ederim.',
    ].join('\n'));
    expect(text).not.toMatch(/çölyak|alerji|hipertansiyon/iu);
    expect(producerMessage([result('yumurta_alerjisi')], mentions, null)).toContain('(ürünün adı)');
  });

  it('uses no forbidden word', () => {
    expect(Object.entries(tr).filter(([key]) => key.startsWith('ask.')).flatMap(([, text]) => findForbidden(text))).toEqual([]);
  });
});

describe('on screen', () => {
  const analysis = (...results: ConditionResult[]): AnalysisResponse => ({
    request_id: '5b0c9f0e-0000-4000-8000-000000000000', versions: {} as AnalysisResponse['versions'], mentions, results,
  });
  beforeEach(() => {
    resetSession();
    updateSession({ catalog: conditionsFixture.conditions, selected: ['colyak'], analysis: analysis(result('colyak', 'UNVERIFIED', [claim])) });
  });

  it('"Neden?" shows what would settle it and opens the question', async () => {
    const onAsk = jest.fn();
    await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} onAsk={onAsk} />);
    expect(screen.getByRole('header', { name: t('ask.heading') })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t('ask.open') }));
    expect(onAsk).toHaveBeenCalled();
  });

  it('a settled result has no such box', async () => {
    updateSession({ analysis: analysis(result('colyak', 'NOT_SUITABLE')) });
    await render(<WhyScreen conditionId="colyak" onBack={jest.fn()} onAsk={jest.fn()} />);
    expect(screen.queryByText(t('ask.heading'))).toBeNull();
  });

  it('the draft can be changed, and says that an answer does not change the result', async () => {
    await render(<AskScreen onBack={jest.fn()} />);
    expect(screen.getByLabelText(t('ask.title')).props.value).toContain('gluten (buğday');
    expect(screen.getByText(t('ask.after'))).toBeTruthy();
  });

  it('asks only about the open person', async () => {
    updateSession({ analysis: analysis(result('colyak', 'UNVERIFIED', [claim]), result('susam_alerjisi')) });
    await render(<AskScreen onBack={jest.fn()} />);
    expect(screen.getByLabelText(t('ask.title')).props.value).not.toContain('susam');
  });
});
