'use client';

let memoryBrowserKey = '';
const BROWSER_STORAGE_KEY = 'affinitystudio_guest_browser';

function randomHexKey(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getOrCreateBrowserKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    const existing = window.localStorage.getItem(BROWSER_STORAGE_KEY)?.trim();
    if (existing && /^[a-f0-9]{64}$/.test(existing)) {
      memoryBrowserKey = existing;
      return existing;
    }
    const created = memoryBrowserKey || randomHexKey();
    memoryBrowserKey = created;
    window.localStorage.setItem(BROWSER_STORAGE_KEY, created);
    return created;
  } catch {
    if (!memoryBrowserKey) memoryBrowserKey = randomHexKey();
    return memoryBrowserKey;
  }
}

export function collectDeviceSignalString(): string {
  const nav = (typeof navigator !== 'undefined' ? navigator : {}) as Partial<Navigator> & {
    deviceMemory?: number;
  };
  let timezone = 'UTC';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    timezone = 'UTC';
  }
  const scr = typeof screen !== 'undefined' ? screen : { width: 0, height: 0, colorDepth: 24 };
  const pixelRatio =
    typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
      ? window.devicePixelRatio
      : 1;

  return [
    nav.userAgent || '',
    nav.platform || '',
    nav.language || '',
    nav.hardwareConcurrency || 0,
    nav.deviceMemory ?? '',
    scr.width || 0,
    scr.height || 0,
    scr.colorDepth || 24,
    pixelRatio,
    timezone,
    nav.maxTouchPoints || 0,
  ].join('|');
}
