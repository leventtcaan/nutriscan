import type { Problem } from './types';

type ApiErrorKind = 'network' | 'timeout' | 'http' | 'invalid_response';

export class ApiError extends Error {
  readonly status?: number;
  readonly problem?: Problem;
  readonly retryAfterSeconds?: number;

  constructor(
    readonly kind: ApiErrorKind,
    message: string,
    { status, problem, retryAfterSeconds }: { status?: number; problem?: Problem; retryAfterSeconds?: number } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.problem = problem;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
