import reviewedFixture from '../src/api/mock/analysis-reviewed.json';
import type { AnalysisResponse } from '../src/api/types';
import { getSession, resetSession, startManual, updateSession } from '../src/state/session';

describe('in-memory session (07 §5: answer kept only for this session)', () => {
  it('starts without an analysis; a new product (startManual) and resetSession drop it', () => {
    resetSession();
    expect(getSession().analysis).toBeNull();
    updateSession({ analysis: reviewedFixture as AnalysisResponse });
    startManual();
    expect(getSession().analysis).toBeNull();
    updateSession({ analysis: reviewedFixture as AnalysisResponse });
    resetSession();
    expect(getSession().analysis).toBeNull();
  });
});
