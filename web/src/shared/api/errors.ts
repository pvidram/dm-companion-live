/** Codes the API sends in ProblemDetails `code` that have their own message. */
const KNOWN_CODES = new Set([
  'InvalidValue',
  'CharacterNotFound',
  'MonsterNotFound',
  'Conflict',
  'NotAllowed',
  'Antiforgery',
]);

export class ApiError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(status: number, code: string | null) {
    super(code ?? `HTTP ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function problemCode(body: unknown): string | null {
  return typeof body === 'object' && body !== null && 'code' in body && typeof body.code === 'string'
    ? body.code
    : null;
}

export async function readProblemCode(response: Response): Promise<string | null> {
  try {
    return problemCode(await response.clone().json());
  } catch {
    return null;
  }
}

/** The data of an openapi-fetch call, or an ApiError carrying the status and the problem code. */
export async function unwrap<T>(
  request: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  const { data, error, response } = await request;
  if (!response.ok) {
    throw new ApiError(response.status, problemCode(error));
  }

  return data as T;
}

/** The i18n key of the message to show for an error. */
export function errorMessageKey(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code && KNOWN_CODES.has(error.code)) {
      return `errors.${error.code}`;
    }

    if (error.status === 404) {
      return 'errors.NotFound';
    }

    return error.status >= 500 ? 'errors.server' : 'errors.unknown';
  }

  return error instanceof TypeError ? 'errors.network' : 'errors.unknown';
}
