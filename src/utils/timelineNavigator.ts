// The message list renders only the messages near the screen, so a message further away has no
// element to scroll to. The list registers how to bring one into view, for jumps that start
// outside it (replies, pinned messages, search results, permalinks).

/** Scrolls the list to the message; `onSettled` gets its element once it is drawn, if it is */
type TimelineRevealer = (eventId: string, onSettled: (element: Element | null) => void) => boolean;

let revealer: TimelineRevealer | null = null;

/** Registers the list's revealer; returns the function that removes it again */
export function setTimelineRevealer(next: TimelineRevealer): () => void {
  revealer = next;
  return () => {
    if (revealer === next) revealer = null;
  };
}

/**
 * Brings a message of the open chat into view. Returns false when the loaded timeline does not
 * hold it, so the caller can load older history first.
 */
export function revealTimelineEvent(
  eventId: string,
  onSettled: (element: Element | null) => void,
): boolean {
  return revealer ? revealer(eventId, onSettled) : false;
}
