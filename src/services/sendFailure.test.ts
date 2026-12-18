import { afterEach, describe, expect, it, vi } from 'vitest';
import { isKeptAsNotSent, MessageNotSentError, sendErrorReason } from './sendFailure';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sendFailure', () => {
  it('tells a message kept in the chat as not sent from one that never got there', () => {
    expect(isKeptAsNotSent(new MessageNotSentError(new Error('x')))).toBe(true);
    expect(isKeptAsNotSent(new Error('x'))).toBe(false);
  });

  it('gives the reason in words, and says so when there is no network', () => {
    expect(sendErrorReason(new MessageNotSentError(new Error('M_FORBIDDEN: You are banned')))).toBe(
      'M_FORBIDDEN: You are banned',
    );
    expect(sendErrorReason('something odd')).toBe('the server did not accept it');
    vi.stubGlobal('navigator', { onLine: false });
    expect(sendErrorReason(new Error('fetch failed'))).toBe('no internet connection');
  });
});
