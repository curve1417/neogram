// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const LEGACY_KEY = 'neogram:matrixSession:v1';

const session = {
  baseUrl: 'https://matrix.example.org',
  serverName: 'example.org',
  userId: '@anna:example.org',
  accessToken: 'syt_secret',
  deviceId: 'DEVICE',
  specVersions: ['v1.11'],
  loggedInAt: 1,
};

// Stand-ins for the Capacitor bridge and the Keychain / Keystore plugin
let native = true;
let keychain = new Map<string, string>();
let keychainBroken = false;

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => native },
}));

vi.mock('@capgo/capacitor-secure-storage', () => ({
  SecureStorage: {
    get: async ({ key }: { key: string }) => {
      if (keychainBroken) throw new Error('Keychain unavailable');
      return { value: keychain.get(key) ?? null };
    },
    set: async ({ key, value }: { key: string; value: string }) => {
      if (keychainBroken) throw new Error('Keychain unavailable');
      keychain.set(key, value);
    },
    remove: async ({ key }: { key: string }) => {
      keychain.delete(key);
    },
  },
}));

// The module decides at import whether it runs in an app, so every test imports it afresh
async function freshModule() {
  vi.resetModules();
  return import('./sessionStorage');
}

beforeEach(() => {
  native = true;
  keychain = new Map();
  keychainBroken = false;
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('session storage in the Android and iOS apps', () => {
  it('moves a signed-in session out of localStorage into the Keychain', async () => {
    localStorage.setItem(LEGACY_KEY, JSON.stringify(session));
    const store = await freshModule();
    await store.prepareMatrixSession();

    expect(store.loadMatrixSession()?.accessToken).toBe('syt_secret');
    expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
    expect(JSON.parse(keychain.get('matrixSession') ?? '{}').accessToken).toBe('syt_secret');
  });

  it('saves and clears the session in the Keychain only', async () => {
    const store = await freshModule();
    await store.prepareMatrixSession();
    store.saveMatrixSession(session as never);
    await Promise.resolve();

    expect(keychain.has('matrixSession')).toBe(true);
    expect(localStorage.getItem(LEGACY_KEY)).toBeNull();

    store.clearMatrixSession();
    await Promise.resolve();
    expect(keychain.has('matrixSession')).toBe(false);
    expect(store.loadMatrixSession()).toBeNull();
  });

  it('keeps using localStorage, and stays signed in, when the Keychain fails', async () => {
    localStorage.setItem(LEGACY_KEY, JSON.stringify(session));
    keychainBroken = true;
    const store = await freshModule();
    await store.prepareMatrixSession();

    expect(store.loadMatrixSession()?.accessToken).toBe('syt_secret');
    expect(localStorage.getItem(LEGACY_KEY)).not.toBeNull();
  });
});

describe('session storage in the browser', () => {
  it('stays in localStorage and never touches the Keychain', async () => {
    native = false;
    const store = await freshModule();
    await store.prepareMatrixSession();
    store.saveMatrixSession(session as never);

    expect(JSON.parse(localStorage.getItem(LEGACY_KEY) ?? '{}').accessToken).toBe('syt_secret');
    expect(keychain.size).toBe(0);
    expect(store.loadMatrixSession()?.userId).toBe('@anna:example.org');
  });
});
