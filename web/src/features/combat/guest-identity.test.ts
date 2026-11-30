import { describe, expect, it } from 'vitest';
import { blockStorage } from '@/test/block-storage';
import { clearGuest, type GuestIdentity, readGuest, resetGuestMemory, saveGuest } from './guest-identity';

const identity: GuestIdentity = {
  sessionId: '55555555-0000-0000-0000-000000000001',
  guestId: '66666666-0000-0000-0000-000000000001',
  name: 'Ana',
  token: 'token-1',
};

describe('guest identity', () => {
  it('stores and reads the identity under dmcl.guest.<CODE>, whatever the case of the code', () => {
    saveGuest('k7m2qx', identity);

    expect(localStorage.getItem('dmcl.guest.K7M2QX')).toBe(JSON.stringify(identity));
    expect(readGuest('K7M2QX')).toEqual(identity);
  });

  it('forgets the identity', () => {
    saveGuest('K7M2QX', identity);

    clearGuest('K7M2QX');

    expect(readGuest('K7M2QX')).toBeNull();
  });

  it.each(['not json', '{}', '{"sessionId":1}', 'null'])(
    'ignores a stored value that is not an identity: %s',
    (raw) => {
      localStorage.setItem('dmcl.guest.K7M2QX', raw);

      expect(readGuest('K7M2QX')).toBeNull();
    },
  );

  it('keeps the identity in memory when the browser has no usable storage', () => {
    const unblock = blockStorage();
    try {
      expect(() => saveGuest('K7M2QX', identity)).not.toThrow();
      expect(readGuest('K7M2QX')).toEqual(identity);
      expect(() => clearGuest('K7M2QX')).not.toThrow();
      expect(readGuest('K7M2QX')).toBeNull();
    } finally {
      unblock();
    }
  });

  it('resetGuestMemory forgets what was kept in memory while storage was blocked', () => {
    const unblock = blockStorage();
    try {
      saveGuest('K7M2QX', identity);
      resetGuestMemory();

      expect(readGuest('K7M2QX')).toBeNull();
    } finally {
      unblock();
    }
  });
});
