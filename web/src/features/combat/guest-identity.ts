/** What a player keeps between page loads: who they are in one combat and the token that proves it. */
export interface GuestIdentity {
  sessionId: string;
  guestId: string;
  name: string;
  token: string;
}

const keyFor = (code: string) => `dmcl.guest.${code.trim().toUpperCase()}`;

function isGuestIdentity(value: unknown): value is GuestIdentity {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const fields = value as Record<string, unknown>;
  return ['sessionId', 'guestId', 'name', 'token'].every((field) => typeof fields[field] === 'string');
}

// Storage can be missing or blocked (private windows, site data off). Then the identity lives in memory for the
// rest of the page session: a player can still join and play, and only a reload sends them back to the form.
const memory = new Map<string, GuestIdentity>();

/** Forgets what was kept in memory while storage was blocked (tests call it between cases). */
export function resetGuestMemory(): void {
  memory.clear();
}

export function readGuest(code: string): GuestIdentity | null {
  const key = keyFor(code);
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) {
      return null;
    }

    const value: unknown = JSON.parse(raw);
    return isGuestIdentity(value) ? value : null;
  } catch {
    return memory.get(key) ?? null;
  }
}

export function saveGuest(code: string, identity: GuestIdentity): void {
  const key = keyFor(code);
  try {
    localStorage.setItem(key, JSON.stringify(identity));
  } catch {
    memory.set(key, identity);
  }
}

export function clearGuest(code: string): void {
  const key = keyFor(code);
  memory.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing stored to clear.
  }
}
