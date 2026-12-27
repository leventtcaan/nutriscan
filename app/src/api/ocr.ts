import type { components } from './schema';

export type OcrReading = components['schemas']['OcrResponse'];

type OcrErrorCode = 'busy' | 'timeout' | 'tooLarge' | 'unavailable';

export class OcrError extends Error {
  constructor(readonly code: OcrErrorCode) {
    super(code);
  }
}

export type OcrClient = (imageBase64: string, signal?: AbortSignal) => Promise<OcrReading>;

export function resolveOcrUrl(value: string | undefined): string | undefined {
  const url = value?.trim();
  return url && /^https:\/\/[^/\s?#@]+(?:\/[^\s?#]*)?$/i.test(url) ? url : undefined;
}

export function createOcrClient(
  url: string,
  { fetchImpl = fetch, timeoutMs = 10000 }: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): OcrClient {
  return async (imageBase64, signal) => {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (signal?.aborted) throw new OcrError('unavailable');
    signal?.addEventListener('abort', cancel, { once: true });

    async function upload(): Promise<OcrReading> {
      const payload: components['schemas']['OcrRequest'] = { image_base64: imageBase64 };
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
        redirect: 'error',
      });
      if (response.status === 413) throw new OcrError('tooLarge');
      if (response.status === 429) throw new OcrError('busy');
      if (response.status === 504) throw new OcrError('timeout');
      if (!response.ok) throw new OcrError('unavailable');

      const body: unknown = await response.json();
      if (!isReading(body)) throw new OcrError('unavailable');
      return body;
    }

    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new OcrError('timeout'));
        cancel();
      }, timeoutMs);
    });
    try {
      return await Promise.race([upload(), timeout]);
    } catch (error) {
      if (error instanceof OcrError) throw error;
      throw new OcrError('unavailable');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isBox(value: unknown): boolean {
  return isRecord(value) && ['x', 'y', 'width', 'height'].every((key) => {
    const component = value[key];
    return typeof component === 'number' && Number.isFinite(component) && component >= 0 && component <= 1;
  });
}

function isWord(value: unknown): boolean {
  return isRecord(value) && typeof value.text === 'string' && isBox(value.box);
}

function isReading(value: unknown): value is OcrReading {
  return isRecord(value) && typeof value.text === 'string' &&
    typeof value.width === 'number' && Number.isInteger(value.width) && value.width >= 0 &&
    typeof value.height === 'number' && Number.isInteger(value.height) && value.height >= 0 &&
    Array.isArray(value.lines) && value.lines.every((line: unknown) =>
      isRecord(line) && isWord(line) && typeof line.confidence === 'number' &&
      line.confidence >= 0 && line.confidence <= 1 && Array.isArray(line.words) && line.words.every(isWord));
}
