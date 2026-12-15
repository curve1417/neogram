import { Capacitor } from '@capacitor/core';
import { SecureStorage } from '@capgo/capacitor-secure-storage';
import type { UserId } from '../types/matrix';

export interface MatrixSession {
  baseUrl: string;
  serverName: string;
  userId: UserId;
  accessToken: string;
  deviceId: string;
  specVersions: string[];
  loggedInAt: number;
}

const SESSION_STORAGE_KEY = 'neogram:matrixSession:v1';
const PENDING_SSO_BASE_URL_KEY = 'neogram:pendingSsoBaseUrl:v1';

/**
 * In the Android and iOS apps the session, with its access token, lives in the Keychain (iOS) or is
 * encrypted with a key from the Keystore (Android), on this device only and outside backups. The
 * browser has nothing like it, so there it stays in `localStorage`. Reading the Keychain is
 * asynchronous while the store wants the session at once, so `prepareMatrixSession` reads it before
 * the app starts (src/main.tsx) and keeps it here.
 */
const useSecureStorage = Capacitor.isNativePlatform();
const SECURE_SESSION_KEY = 'matrixSession';
let preparedSession: string | null | undefined;

function writeSecureSession(raw: string): Promise<void> {
  return SecureStorage.set({
    key: SECURE_SESSION_KEY,
    value: raw,
    accessibility: 'afterFirstUnlockThisDeviceOnly',
    sync: false,
  });
}

export async function prepareMatrixSession(): Promise<void> {
  if (!useSecureStorage) return;
  try {
    const { value } = await SecureStorage.get({ key: SECURE_SESSION_KEY });
    let raw = value;
    const legacy = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw && legacy) {
      // A session from before the move: it moves over, and nobody has to sign in again
      await writeSecureSession(legacy);
      raw = legacy;
    }
    // Only once the Keychain holds it, so a failure above keeps the old copy
    localStorage.removeItem(SESSION_STORAGE_KEY);
    preparedSession = raw;
  } catch {
    // Without a working Keychain the app falls back to `localStorage` rather than signing out
    preparedSession = undefined;
  }
}

function parseMatrixSession(raw: string | null): MatrixSession | null {
  try {
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MatrixSession>;
    if (
      typeof parsed.baseUrl === 'string' &&
      typeof parsed.userId === 'string' &&
      typeof parsed.accessToken === 'string' &&
      typeof parsed.deviceId === 'string'
    ) {
      return {
        baseUrl: parsed.baseUrl,
        serverName: parsed.serverName ?? new URL(parsed.baseUrl).host,
        userId: parsed.userId as UserId,
        accessToken: parsed.accessToken,
        deviceId: parsed.deviceId,
        specVersions: Array.isArray(parsed.specVersions) ? parsed.specVersions : [],
        loggedInAt: typeof parsed.loggedInAt === 'number' ? parsed.loggedInAt : Date.now(),
      };
    }
  } catch {
    // ignore corrupted storage
  }
  return null;
}

export function loadMatrixSession(): MatrixSession | null {
  if (preparedSession !== undefined) return parseMatrixSession(preparedSession);
  try {
    return parseMatrixSession(localStorage.getItem(SESSION_STORAGE_KEY));
  } catch {
    return null;
  }
}

function saveToLocalStorage(raw: string): void {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, raw);
  } catch {
    // ignore storage errors
  }
}

export function saveMatrixSession(session: MatrixSession): void {
  const raw = JSON.stringify(session);
  if (preparedSession !== undefined) {
    preparedSession = raw;
    // Should the Keychain refuse, `localStorage` keeps the session, so the next start is still signed in
    void writeSecureSession(raw).catch(() => saveToLocalStorage(raw));
    return;
  }
  saveToLocalStorage(raw);
}

export function clearMatrixSession(): void {
  if (preparedSession !== undefined) {
    preparedSession = null;
    void SecureStorage.remove({ key: SECURE_SESSION_KEY }).catch(() => {});
  }
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function setPendingSsoServer(baseUrl: string, serverName: string): void {
  try {
    sessionStorage.setItem(PENDING_SSO_BASE_URL_KEY, JSON.stringify({ baseUrl, serverName }));
  } catch {
    // ignore
  }
}

export function consumePendingSsoServer(): { baseUrl: string; serverName: string } | null {
  try {
    const raw = sessionStorage.getItem(PENDING_SSO_BASE_URL_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(PENDING_SSO_BASE_URL_KEY);
    return JSON.parse(raw) as { baseUrl: string; serverName: string };
  } catch {
    return null;
  }
}
