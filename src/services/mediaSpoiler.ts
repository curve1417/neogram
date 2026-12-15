/**
 * Spoiler photos and videos. Matrix has no spoiler for media in the spec yet, so clients mark it
 * with keys of their own at the top level of the message content:
 * - `page.codeberg.everypizza.msc4193.spoiler: true`, the unstable key of MSC4193 ("Spoilers on
 *   media"), written and read by Cinny and the mautrix-discord bridge. MSC4193 names the stable key
 *   `m.spoiler`, an object with an optional `reason`.
 * - `fi.mau.spoiler: true` from the mautrix bridges (Telegram) and Beeper
 * - `org.neogram.spoiler: true`, Neogram's own
 * - `xyz.amorgan.spoiler`, an older key, read only
 *
 * Neogram sends the first three and treats any of them as a spoiler. A client that knows none of
 * them shows the photo or video as it is.
 */

export const MSC4193_SPOILER_KEY = 'page.codeberg.everypizza.msc4193.spoiler';
const STABLE_SPOILER_KEY = 'm.spoiler';

const SPOILER_KEYS = [
  MSC4193_SPOILER_KEY,
  STABLE_SPOILER_KEY,
  'fi.mau.spoiler',
  'org.neogram.spoiler',
  'xyz.amorgan.spoiler',
] as const;

/** Keys the bridges have also been seen to put into `info` rather than the content itself */
const SPOILER_INFO_KEYS = ['fi.mau.spoiler', 'xyz.amorgan.spoiler'] as const;

/** Whether a message's photo or video is marked as a spoiler by any client's key */
export function isMediaSpoiler(
  content: Record<string, unknown>,
  info?: Record<string, unknown>
): boolean {
  // Truthy rather than `=== true`: `m.spoiler` is an object, and Cinny writes `false` for media
  // that is not a spoiler
  return (
    SPOILER_KEYS.some((key) => Boolean(content[key])) ||
    (info !== undefined && SPOILER_INFO_KEYS.some((key) => Boolean(info[key])))
  );
}

/** The keys that mark a photo or video being sent as a spoiler */
export function spoilerContentKeys(): Record<string, true> {
  return {
    [MSC4193_SPOILER_KEY]: true,
    'fi.mau.spoiler': true,
    'org.neogram.spoiler': true,
  };
}
