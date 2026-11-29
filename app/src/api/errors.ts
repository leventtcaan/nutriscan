import type { Problem } from './types';

type ApiErrorKind = 'network' | 'timeout' | 'http' | 'invalid_response';

export class ApiError extends Error {
  readonly status?: number;
  readonly problem?: Problem;

  constructor(
    readonly kind: ApiErrorKind,
    message: string,
    { status, problem }: { status?: number; problem?: Problem } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.problem = problem;
  }
}
