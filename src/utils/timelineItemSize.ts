import type { TimelineRenderItem } from './grouping';
import {
  computeImageBubbleBox,
  MAX_IMAGE_BUBBLE_H,
  MAX_VIDEO_CARD_H,
  MAX_VIDEO_CARD_W,
  VIDEO_CARD_VIEWPORT_SHARE,
  videoAspectRatio,
} from './mediaBox';

/** The room a message list has: what a photo's or video's drawn size depends on */
export interface TimelineLayout {
  /** The list's width without its side padding */
  contentWidth: number;
  /** The window's width; a video card is at most 72% of it wide */
  viewportWidth: number;
}

/** A wide desktop window, for a guess made before the list has been laid out */
export const DEFAULT_TIMELINE_LAYOUT: TimelineLayout = { contentWidth: 600, viewportWidth: 1280 };

// From the CSS: the messages are at most 740px wide (.timeline-inner), a row has 6px padding on
// each side (.msg-row), .bubble-wrap is at most min(500px, 82%) of the row, a bubble with a photo
// or video at most 400px, with 4px padding around the media
const TIMELINE_MAX_W = 740;
const ROW_PADDING = 6;
const BUBBLE_MAX_W = 500;
const BUBBLE_MAX_SHARE = 0.82;
const MEDIA_BUBBLE_MAX_W = 400;
const MEDIA_BUBBLE_PADDING = 4;
/** A bubble with a caption is at least 240px wide, and a photo in it grows to that width */
const CAPTIONED_MEDIA_BUBBLE_MIN_W = 240;

// Measured in the browser: what a message takes besides the photo or video itself (bubble
// padding and border), and the height of the cards with no picture
const AROUND_IMAGE = 16;
const AROUND_VIDEO = 34;
const CAPTION = 32;
const SENDER_NAME = 20;
const VIDEO_NOTE = 218;
const VOICE_MESSAGE = 79;
const AUDIO_TRACK = 85;
const FILE_CARD = 111;
/** Media whose size is not known up front (a photo without dimensions, a sticker, a location) */
const OTHER_MEDIA = 260;
const TEXT = 56;

/**
 * A first guess at an item's height, until it has been drawn and measured. The closer it is, the
 * less the list moves when it measures items, for example while scrolling up into older photos.
 */
export function estimateTimelineItemSize(
  item: TimelineRenderItem | undefined,
  layout: TimelineLayout = DEFAULT_TIMELINE_LAYOUT
): number {
  if (!item) return 64;
  if (item.kind === 'date') return 46;
  if (item.kind === 'album') return 320;
  const gap = item.position === 'single' || item.position === 'first' ? 8 : 2;
  const { event } = item;
  if (event.isSystemNotice) return 40;
  const media = event.content.media;
  if (!media) return TEXT + gap;

  const hasCaption = Boolean(event.content.body);
  const extra = gap + (hasCaption ? CAPTION : 0) + (item.showSenderName ? SENDER_NAME : 0);
  const rowW = Math.min(layout.contentWidth, TIMELINE_MAX_W) - 2 * ROW_PADDING;
  const mediaMaxW =
    Math.min(MEDIA_BUBBLE_MAX_W, BUBBLE_MAX_W, rowW * BUBBLE_MAX_SHARE) - 2 * MEDIA_BUBBLE_PADDING;

  if (event.content.msgtype === 'm.image' && event.type !== 'm.sticker') {
    const box = computeImageBubbleBox(media.width, media.height);
    if (!box) return OTHER_MEDIA + gap;
    const minW = hasCaption ? CAPTIONED_MEDIA_BUBBLE_MIN_W - 2 * MEDIA_BUBBLE_PADDING : 0;
    const drawnW = Math.min(Math.max(box.width, minW), mediaMaxW);
    const drawnH = Math.min(MAX_IMAGE_BUBBLE_H, (box.height * drawnW) / box.width);
    return Math.round(drawnH) + AROUND_IMAGE + extra;
  }

  if (event.content.msgtype === 'm.video') {
    if (media.isVideoNote) return VIDEO_NOTE + gap;
    const cardW = Math.min(
      MAX_VIDEO_CARD_W,
      layout.viewportWidth * VIDEO_CARD_VIEWPORT_SHARE,
      mediaMaxW
    );
    const cardH = Math.min(MAX_VIDEO_CARD_H, cardW / videoAspectRatio(media.width, media.height));
    return Math.round(cardH) + AROUND_VIDEO + extra;
  }

  if (media.kind === 'audio') return (media.isVoice ? VOICE_MESSAGE : AUDIO_TRACK) + gap;
  if (media.kind === 'file') return FILE_CARD + gap;
  return OTHER_MEDIA + gap;
}
