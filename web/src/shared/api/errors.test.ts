import { describe, expect, it } from 'vitest';
import { ApiError, errorMessageKey, unwrap } from './errors';

describe('unwrap', () => {
  it('returns the data of a successful response', async () => {
    const data = await unwrap(
      Promise.resolve({ data: { id: 1 }, response: new Response(null, { status: 200 }) }),
    );

    expect(data).toEqual({ id: 1 });
  });

  it('throws an ApiError with the problem code', async () => {
    const failing = unwrap(
      Promise.resolve({ error: { code: 'InvalidValue' }, response: new Response(null, { status: 400 }) }),
    );

    await expect(failing).rejects.toEqual(new ApiError(400, 'InvalidValue'));
  });
});

describe('errorMessageKey', () => {
  it.each([
    [new ApiError(400, 'InvalidValue'), 'errors.InvalidValue'],
    [new ApiError(404, 'MonsterNotFound'), 'errors.MonsterNotFound'],
    [new ApiError(404, null), 'errors.NotFound'],
    [new ApiError(503, null), 'errors.server'],
    [new ApiError(400, 'SomethingNew'), 'errors.unknown'],
    [new TypeError('Failed to fetch'), 'errors.network'],
    ['nonsense', 'errors.unknown'],
    ['NotYourCharacter', 'errors.NotYourCharacter'],
    ['SessionAlreadyActive', 'errors.SessionAlreadyActive'],
    ['HubError', 'errors.unknown'],
    [new ApiError(409, 'SessionEnded'), 'errors.SessionEnded'],
    [new ApiError(429, null), 'errors.tooManyRequests'],
  ])('maps %o to %s', (error, key) => {
    expect(errorMessageKey(error)).toBe(key);
  });
});
