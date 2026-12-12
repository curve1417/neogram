// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// The Android app wraps this app built with VITE_LIVE_ONLY=true. The flag has to be in place before
// any app module is evaluated, so the app is imported inside the tests, and the test runner has no
// globals, so the cleanup is explicit.
beforeAll(() => {
  vi.stubEnv('VITE_LIVE_ONLY', 'true');
  window.localStorage.removeItem('neogram:matrixSession:v1');
});

afterEach(cleanup);

async function mountSignedOut() {
  const { App } = await import('./App');
  const { useChatStore } = await import('./store/useChatStore');
  render(<App />);
  const form = await screen.findByRole('dialog', { name: 'Connect Matrix Homeserver' });
  return { useChatStore, form };
}

describe('build with VITE_LIVE_ONLY=true', () => {
  it('starts at the sign-in form without the demo chats', async () => {
    const { useChatStore, form } = await mountSignedOut();
    expect(within(form).getByText('Sign in to Matrix')).toBeTruthy();
    // Long enough for an unguarded boot to load the demo adapter and its sample chats
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(useChatStore.getState().rooms).toHaveLength(0);
    expect(screen.queryByText('Neogram HQ')).toBeNull();
  });

  it('keeps the sign-in form open while signed out', async () => {
    const { useChatStore, form } = await mountSignedOut();
    expect(within(form).queryByRole('button', { name: 'Close login modal' })).toBeNull();
    act(() => useChatStore.getState().setLoginModalOpen(false));
    expect(useChatStore.getState().loginModalOpen).toBe(true);
  });

  it('never switches to Demo Mode', async () => {
    const { useChatStore } = await mountSignedOut();
    await act(async () => {
      useChatStore.getState().switchToDemoMode();
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(useChatStore.getState().rooms).toHaveLength(0);
  });
});
