/**
 * The sizes photos and videos take in a chat bubble. MessageBubble and VideoCard draw them with
 * these, and the message list uses the same numbers to guess a message's height before it has been
 * drawn, so the guess matches what is drawn.
 */

export const MAX_IMAGE_BUBBLE_W = 392;
export const MAX_IMAGE_BUBBLE_H = 420;
const MIN_IMAGE_BUBBLE_W = 168;
const MIN_IMAGE_BUBBLE_H = 96;

/**
 * Computes natural Telegram-style image dimensions inside a chat bubble:
 * - Preserves exact aspect ratio for landscape, square, and normal portrait photos
 * - Caps height at 420px so very tall screenshots/images never blow up the timeline
 * - Keeps a readable minimum width (168px) and height (96px) for extreme ratios
 */
export function computeImageBubbleBox(
  width?: number,
  height?: number
): { width: number; height: number; isTallCropped: boolean } | null {
  if (!width || !height || width <= 0 || height <= 0) return null;

  const scale = Math.min(1, MAX_IMAGE_BUBBLE_W / width, MAX_IMAGE_BUBBLE_H / height);
  let w = Math.round(width * scale);
  let h = Math.round(height * scale);
  let isTallCropped = false;

  if (w < MIN_IMAGE_BUBBLE_W && h < MAX_IMAGE_BUBBLE_H) {
    const upScale = Math.min(MIN_IMAGE_BUBBLE_W / w, MAX_IMAGE_BUBBLE_H / h);
    w = Math.round(w * upScale);
    h = Math.round(h * upScale);
  }

  if (w < MIN_IMAGE_BUBBLE_W) {
    w = MIN_IMAGE_BUBBLE_W;
    h = MAX_IMAGE_BUBBLE_H;
    isTallCropped = true;
  }

  if (h < MIN_IMAGE_BUBBLE_H) {
    h = MIN_IMAGE_BUBBLE_H;
  }

  return { width: w, height: h, isTallCropped };
}

/** Width to height of a video card: the video's own, within limits, or 16:9 when it is unknown */
export function videoAspectRatio(width?: number, height?: number): number {
  return width && height ? Math.max(0.65, Math.min(2.1, width / height)) : 16 / 9;
}

/** The video card's CSS (.video-card): width min(360px, 72vw), height at most 360px */
export const MAX_VIDEO_CARD_W = 360;
export const MAX_VIDEO_CARD_H = 360;
export const VIDEO_CARD_VIEWPORT_SHARE = 0.72;
