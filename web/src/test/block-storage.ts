import { vi } from 'vitest';

/** Makes every `localStorage` call throw, like a browser with site data blocked. Returns the function that undoes it. */
export function blockStorage(): () => void {
  const spies = (['getItem', 'setItem', 'removeItem'] as const).map((method) =>
    vi.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw new Error('blocked');
    }),
  );
  return () => spies.forEach((spy) => spy.mockRestore());
}
