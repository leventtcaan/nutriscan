import reviewedFixture from '../src/api/mock/analysis-reviewed.json';
import type { AnalysisResponse } from '../src/api/types';
import { getSession, resetDraft, resetSession, updateSession } from '../src/state/session';

describe('in-memory session (07 §5: answer kept only for this session)', () => {
  it('starts without an analysis; "new label" (resetDraft) and resetSession drop it', () => {
    resetSession();
    expect(getSession().analysis).toBeNull();
    updateSession({ analysis: reviewedFixture as AnalysisResponse });
    resetDraft();
    expect(getSession().analysis).toBeNull();
    updateSession({ analysis: reviewedFixture as AnalysisResponse });
    resetSession();
    expect(getSession().analysis).toBeNull();
  });
});
