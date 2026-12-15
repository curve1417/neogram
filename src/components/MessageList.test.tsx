// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { useChatStore } from '../store/useChatStore';
import type { MatrixRoom, MatrixTimelineEvent } from '../types/matrix';
import { formatDateDivider } from '../utils/format';
import { MessageList } from './MessageList';

// jsdom lays nothing out, so these tests bring a small layout of their own: every message is
// 50px tall unless a test says otherwise, a date divider 30px, a spacer its style height, and the
// chat 400px. Scrolling clamps like a browser's and reports a scroll event afterwards.

const VIEWPORT = 400;
/** The chat's height now: a test shortens it, as the on-screen keyboard does */
let viewportHeight = VIEWPORT;
const MESSAGE_HEIGHT = 50;
const DATE_HEIGHT = 30;
const heights = new Map<string, number>();

function heightOf(el: Element): number {
  const html = el as HTMLElement;
  if (html.classList.contains('timeline-item')) {
    if (html.classList.contains('is-date')) return DATE_HEIGHT;
    const id = html.querySelector('[data-event-id]')?.getAttribute('data-event-id');
    return (id && heights.get(id)) || MESSAGE_HEIGHT;
  }
  if (html.classList.contains('timeline-spacer')) return parseFloat(html.style.height) || 0;
  if (html.classList.contains('timeline-scroll')) return viewportHeight;
  return 0;
}

function contentHeight(scroll: Element): number {
  const inner = scroll.querySelector('.timeline-inner');
  if (!inner) return 0;
  let total = 0;
  for (const child of inner.children) total += heightOf(child);
  return total;
}

const scrollTops = new WeakMap<Element, number>();
const observers = new Set<FakeResizeObserver>();

class FakeResizeObserver {
  private targets = new Set<Element>();
  constructor(private callback: ResizeObserverCallback) {
    observers.add(this);
  }
  // A browser reports every element once right after it is observed
  observe(target: Element) {
    this.targets.add(target);
    queueMicrotask(() => this.fire(target));
  }
  unobserve(target: Element) {
    this.targets.delete(target);
  }
  disconnect() {
    this.targets.clear();
    observers.delete(this);
  }
  /** Reports the element's current size, as a browser does after it changed */
  fire(target: Element) {
    if (!this.targets.has(target)) return;
    const size = heightOf(target);
    const entry = {
      target,
      borderBoxSize: [{ blockSize: size, inlineSize: 600 }],
      contentBoxSize: [{ blockSize: size, inlineSize: 600 }],
      contentRect: { height: size, width: 600 },
    } as unknown as ResizeObserverEntry;
    this.callback([entry], this as unknown as ResizeObserver);
  }
}

const restorers: Array<() => void> = [];
function override(target: object, key: string, descriptor: PropertyDescriptor) {
  const previous = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, ...descriptor });
  restorers.push(() => {
    if (previous) Object.defineProperty(target, key, previous);
    else delete (target as Record<string, unknown>)[key];
  });
}

beforeAll(() => {
  const proto = HTMLElement.prototype;
  override(proto, 'offsetHeight', { get(this: HTMLElement) { return heightOf(this); } });
  override(proto, 'clientHeight', {
    get(this: HTMLElement) { return this.classList.contains('timeline-scroll') ? viewportHeight : 0; },
  });
  override(proto, 'clientWidth', {
    get(this: HTMLElement) { return this.classList.contains('timeline-scroll') ? 600 : 0; },
  });
  override(proto, 'scrollHeight', {
    get(this: HTMLElement) {
      return this.classList.contains('timeline-scroll') ? Math.max(viewportHeight, contentHeight(this)) : 0;
    },
  });
  override(proto, 'scrollTop', {
    // Content that got shorter pulls the position back, as in a browser
    get(this: HTMLElement) {
      return Math.min(scrollTops.get(this) ?? 0, Math.max(0, this.scrollHeight - this.clientHeight));
    },
    set(this: HTMLElement, value: number) {
      const max = Math.max(0, this.scrollHeight - this.clientHeight);
      const next = Math.max(0, Math.min(max, Math.round(value)));
      if (next === (scrollTops.get(this) ?? 0)) return;
      scrollTops.set(this, next);
      queueMicrotask(() => this.dispatchEvent(new Event('scroll')));
    },
  });
  override(Element.prototype, 'scrollTo', {
    value(this: HTMLElement, options: ScrollToOptions | number, y?: number) {
      this.scrollTop = typeof options === 'number' ? (y ?? 0) : (options.top ?? this.scrollTop);
    },
  });
  override(Element.prototype, 'scrollIntoView', { value() {} });
  override(window, 'ResizeObserver', { value: FakeResizeObserver, writable: true });
  if (!globalThis.CSS?.escape) {
    override(globalThis, 'CSS', { value: { escape: (s: string) => s.replace(/["\\]/g, '\\$&') }, writable: true });
  }
});

afterAll(() => {
  while (restorers.length) restorers.pop()!();
});

afterEach(() => {
  cleanup();
  heights.clear();
  viewportHeight = VIEWPORT;
});

beforeEach(() => {
  useChatStore.setState({
    adapterMode: 'mock',
    activeThreadRootId: null,
    inChatSearchOpen: false,
    markRoomReadUnread: vi.fn(async () => {}),
  });
});

const ROOM = {
  roomId: '!list:example.org',
  name: 'List',
  roomKind: 'dm',
  avatarColor: 0,
  encrypted: false,
  description: '',
  memberIds: [],
  unreadCount: 0,
  mentionCount: 0,
  muted: false,
  pinnedOrder: null,
  archived: false,
  pinnedEventIds: [],
  typingUserIds: [],
} as unknown as MatrixRoom;

const DAY_ONE = new Date(2026, 10, 2, 8, 0).getTime();
const DAY_TWO = new Date(2026, 10, 3, 8, 0).getTime();

function message(i: number, overrides: Partial<MatrixTimelineEvent> = {}): MatrixTimelineEvent {
  return {
    eventId: `$e${i}`,
    roomId: ROOM.roomId,
    senderId: '@bob:example.org',
    originServerTs: DAY_ONE + i * 60_000,
    type: 'm.room.message',
    content: { msgtype: 'm.text', body: `Message ${i}` },
    reactions: [],
    ...overrides,
  };
}

function messages(from: number, to: number) {
  const list: MatrixTimelineEvent[] = [];
  for (let i = from; i < to; i++) list.push(message(i));
  return list;
}

/** Lets scroll events, measurements and the list's own scroll commands run out */
async function settle(rounds = 12) {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
}

function renderList(events: MatrixTimelineEvent[]) {
  const view = render(<MessageList room={ROOM} events={events} allRoomEvents={events} />);
  return {
    ...view,
    update: (next: MatrixTimelineEvent[]) =>
      view.rerender(<MessageList room={ROOM} events={next} allRoomEvents={next} />),
  };
}

const scroller = () => document.querySelector('.timeline-scroll') as HTMLElement;
const isDrawn = (id: string) => document.querySelector(`[data-event-id="${id}"]`) !== null;
const distanceFromBottom = () => {
  const el = scroller();
  return el.scrollHeight - el.scrollTop - el.clientHeight;
};

/** Where a message is drawn, measured from the top of the chat's visible area */
function screenTop(id: string): number {
  const inner = scroller().querySelector('.timeline-inner')!;
  let y = 0;
  for (const child of inner.children) {
    if (child.querySelector(`[data-event-id="${id}"]`)) return y - scroller().scrollTop;
    y += heightOf(child);
  }
  throw new Error(`${id} is not drawn`);
}

/** A message fully on screen, away from both edges */
function messageOnScreen(): string {
  const ids = [...document.querySelectorAll('.timeline-item:not(.is-date) [data-event-id]')].map(
    (el) => el.getAttribute('data-event-id')!,
  );
  const id = ids.find((candidate) => {
    const top = screenTop(candidate);
    return top > MESSAGE_HEIGHT && top < VIEWPORT - 2 * MESSAGE_HEIGHT;
  });
  if (!id) throw new Error('no message on screen');
  return id;
}

async function scrollTo(top: number) {
  act(() => {
    scroller().scrollTop = top;
  });
  await settle();
}

describe('MessageList', () => {
  it('opens at the newest message and draws only the messages near the screen', async () => {
    renderList(messages(0, 500));
    await settle();

    expect(distanceFromBottom()).toBe(0);
    expect(isDrawn('$e499')).toBe(true);
    expect(isDrawn('$e0')).toBe(false);
    expect(document.querySelectorAll('.timeline-item').length).toBeLessThan(40);
    expect(document.querySelector('.msg-render-error')).toBeNull();
  });

  it('keeps what is on screen in place when older messages load in above', async () => {
    const { update } = renderList(messages(300, 500));
    await settle();
    await scrollTo(2000);
    const visible = messageOnScreen();
    const before = screenTop(visible);

    update(messages(200, 500));
    await settle();

    expect(screenTop(visible)).toBe(before);
  });

  it('keeps the screen still when a message above it grows, and the newest message in view at the bottom', async () => {
    renderList(messages(0, 300));
    await settle();

    // At the bottom: the newest message's image arrives and makes it taller
    heights.set('$e299', 320);
    act(() => {
      const item = document.querySelector('[data-event-id="$e299"]')!.closest('.timeline-item')!;
      for (const observer of observers) observer.fire(item);
    });
    await settle();
    expect(distanceFromBottom()).toBe(0);

    // Further up: a message drawn above the screen grows; what is on screen stays where it is
    await scrollTo(6000);
    const visible = messageOnScreen();
    const before = screenTop(visible);
    const above = [...document.querySelectorAll('.timeline-item:not(.is-date)')]
      .map((item) => item.querySelector('[data-event-id]')!.getAttribute('data-event-id')!)
      .find((id) => screenTop(id) < -MESSAGE_HEIGHT)!;
    expect(above).toBeTruthy();
    heights.set(above, 260);
    act(() => {
      const item = document.querySelector(`[data-event-id="${above}"]`)!.closest('.timeline-item')!;
      for (const observer of observers) observer.fire(item);
    });
    await settle();
    expect(screenTop(visible)).toBe(before);
  });

  it('keeps what is being read still while scrolling up into messages not measured yet', async () => {
    // Every third message is far taller than the list's first guess
    for (let i = 0; i < 400; i += 3) heights.set(`$e${i}`, 140);
    renderList(messages(0, 400));
    await settle();

    for (let step = 0; step < 6; step++) {
      // A step past the messages drawn beyond the screen's top edge, so new ones appear on screen
      const visible = messageOnScreen();
      const before = screenTop(visible);
      await scrollTo(scroller().scrollTop - 600);
      expect(screenTop(visible)).toBe(before + 600);
    }
  });

  it('follows new messages at the bottom, and counts them instead while scrolled up', async () => {
    const all = messages(0, 300);
    const { update } = renderList(all);
    await settle();

    update([...all, message(300)]);
    await settle();
    expect(distanceFromBottom()).toBe(0);
    expect(isDrawn('$e300')).toBe(true);

    await scrollTo(3000);
    const visible = messageOnScreen();
    const before = screenTop(visible);
    update([...all, message(300), message(301)]);
    await settle();
    expect(screenTop(visible)).toBe(before);
    expect(screen.getByRole('button', { name: 'Scroll to latest messages' }).textContent).toContain('1');

    // A message of one's own brings the chat down to it
    const own = message(302, { senderId: useChatStore.getState().currentUserId });
    update([...all, message(300), message(301), own]);
    await settle();
    expect(distanceFromBottom()).toBe(0);
    expect(isDrawn('$e302')).toBe(true);
  });

  it('keeps the bottom of the chat in place when the on-screen keyboard makes it shorter', async () => {
    renderList(messages(0, 300));
    await settle();
    const resizeChat = async (height: number) => {
      viewportHeight = height;
      act(() => {
        for (const observer of observers) observer.fire(scroller());
      });
      await settle();
    };

    // At the newest message: it stays in view above the keyboard, and after it closes
    await resizeChat(120);
    expect(distanceFromBottom()).toBe(0);
    await resizeChat(VIEWPORT);
    expect(distanceFromBottom()).toBe(0);

    // Scrolled up: what was at the bottom edge of the chat stays at its bottom edge
    await scrollTo(6000);
    const bottomEdge = scroller().scrollTop + scroller().clientHeight;
    await resizeChat(120);
    expect(scroller().scrollTop + scroller().clientHeight).toBe(bottomEdge);
    await resizeChat(VIEWPORT);
    expect(scroller().scrollTop + scroller().clientHeight).toBe(bottomEdge);
  });

  it('jumps to a loaded message that is not drawn, as replies and pinned messages do', async () => {
    renderList(messages(0, 500));
    await settle();
    expect(isDrawn('$e20')).toBe(false);

    act(() => useChatStore.getState().jumpToEvent('$e20'));
    await settle();

    expect(isDrawn('$e20')).toBe(true);
    expect(Math.abs(screenTop('$e20') - (VIEWPORT - MESSAGE_HEIGHT) / 2)).toBeLessThanOrEqual(MESSAGE_HEIGHT);
    expect(useChatStore.getState().highlightedEventId).toBe('$e20');
  });

  it('keeps the date divider of the day at the top drawn, however far down that day goes', async () => {
    const events = [
      ...messages(0, 50),
      ...messages(50, 400).map((ev, i) => ({ ...ev, originServerTs: DAY_TWO + i * 60_000 })),
    ];
    renderList(events);
    await settle();

    const dates = [...document.querySelectorAll('.timeline-item.is-date')].map((d) => d.textContent);
    expect(dates).toEqual([formatDateDivider(DAY_TWO)]);
    expect(isDrawn('$e60')).toBe(false);
  });

  it('keeps a voice message mounted while it plays', async () => {
    const voice = message(5, {
      content: {
        msgtype: 'm.audio',
        body: 'Voice message',
        media: { kind: 'audio', name: 'voice.ogg', mimeType: 'audio/ogg', isVoice: true, durationSec: 600 },
      },
    });
    const events = [...messages(0, 5), voice, ...messages(6, 300)];
    renderList(events);
    await settle();
    await scrollTo(0);

    fireEvent.click(screen.getByRole('button', { name: 'Play voice message' }));
    await scrollTo(100_000);
    expect(distanceFromBottom()).toBe(0);
    expect(isDrawn('$e5')).toBe(true);
    expect(isDrawn('$e40')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Pause voice message' }));
    await settle();
    expect(isDrawn('$e5')).toBe(false);
  });
});
