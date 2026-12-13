import { createContext, useContext, useEffect } from 'react';

// The message list unmounts messages scrolled far out of view. Something that plays (a voice
// message, an audio file, a video message with sound) would stop with it, so while it plays it
// asks the list to keep its message mounted.

/** The list item a component is drawn in; null outside the message list */
export const TimelineItemKeyContext = createContext<string | null>(null);

/** Counts a keep-mounted request up (true) or down (false) for a list item */
export const TimelineKeepMountedContext = createContext<((itemKey: string, keep: boolean) => void) | null>(
  null,
);

/** Keeps the message this component is drawn in mounted while `active` */
export function useKeepTimelineItemMounted(active: boolean) {
  const itemKey = useContext(TimelineItemKeyContext);
  const setKeepMounted = useContext(TimelineKeepMountedContext);
  useEffect(() => {
    if (!active || itemKey === null || !setKeepMounted) return;
    setKeepMounted(itemKey, true);
    return () => setKeepMounted(itemKey, false);
  }, [active, itemKey, setKeepMounted]);
}
