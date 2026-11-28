import type { StorageLike } from '../core/types';

/** In-memory fallback used when the browser storage is unavailable. */
function createMemoryStorage(): StorageLike {
  const entries = new Map<string, string>();
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => {
      entries.set(key, value);
    },
  };
}

/**
 * Returns the browser localStorage when it can be reached.
 * Accessing it throws in some sandboxes (file:// pages, blocked cookies),
 * so every access is guarded.
 */
function readLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    const candidate = window.localStorage;
    if (!candidate) return null;
    return candidate;
  } catch {
    return null;
  }
}

/**
 * Creates a StorageLike adapter on top of window.localStorage.
 *
 * The adapter never throws: when localStorage is missing or rejects an
 * operation the values are kept in an in-memory map instead, so the game
 * keeps running on file:// pages and in private browsing mode.
 */
export function createLocalStorageAdapter(): StorageLike {
  const memory = createMemoryStorage();
  let local = readLocalStorage();

  if (!local) return memory;

  return {
    getItem(key: string): string | null {
      if (!local) return memory.getItem(key);
      try {
        return local.getItem(key);
      } catch {
        local = null;
        return memory.getItem(key);
      }
    },
    setItem(key: string, value: string): void {
      if (!local) {
        memory.setItem(key, value);
        return;
      }
      try {
        local.setItem(key, value);
      } catch {
        local = null;
        memory.setItem(key, value);
      }
    },
  };
}
