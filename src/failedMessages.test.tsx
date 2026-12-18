// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { useChatStore } from './store/useChatStore';

// Demo Mode fails a message while the browser is offline, as a real server would. jsdom does not
// lay out the message list, so what is drawn there was checked in a browser; this checks the rest
const setOnline = (online: boolean) =>
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online });

beforeEach(() => setOnline(true));
afterEach(() => {
  cleanup();
  setOnline(true);
});

async function typeAndSend(body: string) {
  const input = screen.getByRole('textbox', { name: 'Message input' }) as HTMLTextAreaElement;
  fireEvent.change(input, { target: { value: body } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
  });
  return input;
}

function findSent(body: string) {
  const { activeRoomId, timelines } = useChatStore.getState();
  if (!activeRoomId) return undefined;
  return (timelines[activeRoomId] ?? []).find((e) => e.content.body === body);
}

describe('A message that was not sent', () => {
  it('stays in the chat marked as failed, without being given back, and goes with Retry', async () => {
    render(<App />);
    await screen.findAllByText('Saved Messages');
    setOnline(false);
    const input = await typeAndSend('Are you there?');

    await waitFor(() => expect(findSent('Are you there?')?.status).toBe('failed'));
    // The text is in the chat, so it is not put back in the field as well
    expect(input.value).toBe('');

    setOnline(true);
    const { activeRoomId } = useChatStore.getState();
    await act(() => useChatStore.getState().resendMessage(activeRoomId!, findSent('Are you there?')!.eventId));
    await waitFor(() => expect(findSent('Are you there?')?.status).not.toBe('failed'));
  });

  it('is gone from the chat after Delete', async () => {
    render(<App />);
    await screen.findAllByText('Saved Messages');
    setOnline(false);
    await typeAndSend('Never mind');
    await waitFor(() => expect(findSent('Never mind')?.status).toBe('failed'));

    const { activeRoomId } = useChatStore.getState();
    await act(() => useChatStore.getState().discardMessage(activeRoomId!, findSent('Never mind')!.eventId));
    expect(findSent('Never mind')).toBeUndefined();
  });

  it('comes back into the message field when it never reached the chat', async () => {
    render(<App />);
    await screen.findAllByText('Saved Messages');
    const realSend = useChatStore.getState().sendMessage;
    useChatStore.setState({
      sendMessage: async () => {
        throw new Error('Matrix client is not connected.');
      },
    });
    try {
      const input = await typeAndSend('Hello again');
      await waitFor(() => expect(input.value).toBe('Hello again'));
    } finally {
      useChatStore.setState({ sendMessage: realSend });
    }
  });
});
