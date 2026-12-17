export interface OcrEngine {
  isSupported: boolean;
  extractTextFromImage: (uri: string) => Promise<string[]>;
}

export interface OcrResult {
  text: string;
  lineCount: number;
  durationMs: number;
  empty: boolean;
}

export class OcrTrialError extends Error {
  readonly code: 'missing-image' | 'unsupported' | 'missing-native-module';

  constructor(code: OcrTrialError['code']) {
    super(code);
    this.name = 'OcrTrialError';
    this.code = code;
  }
}

export async function recognizeImage(
  uri: string,
  engine: OcrEngine,
  now: () => number = () => performance.now(),
): Promise<OcrResult> {
  if (!uri.trim()) throw new OcrTrialError('missing-image');
  if (!engine.isSupported) throw new OcrTrialError('unsupported');

  const start = now();
  const lines = await engine.extractTextFromImage(uri);
  const durationMs = now() - start;
  const text = lines.join('\n');

  return { text, lineCount: lines.length, durationMs, empty: !text.trim() };
}
