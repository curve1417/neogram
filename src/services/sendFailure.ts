/**
 * Sending failed, but the message stays in the chat marked as not sent (a red mark, with Retry and
 * Delete). The composer then has nothing to give back: the text is in the chat, not lost.
 */
export class MessageNotSentError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error && cause.message ? cause.message : 'The message was not sent.');
    this.name = 'MessageNotSentError';
    this.cause = cause;
  }
}

export function isKeptAsNotSent(err: unknown): boolean {
  return err instanceof MessageNotSentError;
}

/** The reason in words for a toast, after "Not sent: " */
export function sendErrorReason(err: unknown): string {
  const cause = err instanceof MessageNotSentError ? err.cause : err;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'no internet connection';
  if (cause instanceof Error && cause.message) return cause.message;
  return 'the server did not accept it';
}
