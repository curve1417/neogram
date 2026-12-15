import { describe, expect, it } from 'vitest';
import type { MatrixTimelineEvent, MessageMedia } from '../types/matrix';
import type { GroupedMessageItem } from './grouping';
import { estimateTimelineItemSize, type TimelineLayout } from './timelineItemSize';

// The expected heights are what the browser drew for these messages (Chromium, demo chat with one
// person): a wide window, and an iPhone-sized one (375px wide, 10px side padding on the list)
const DESKTOP: TimelineLayout = { contentWidth: 570, viewportWidth: 1024 };
const PHONE: TimelineLayout = { contentWidth: 349, viewportWidth: 375 };

function message(
  msgtype: string,
  media: Partial<MessageMedia> | undefined,
  { body = '', showSenderName = false } = {}
): GroupedMessageItem {
  const event = {
    eventId: '$e',
    roomId: '!r',
    senderId: '@a:x',
    originServerTs: 0,
    type: 'm.room.message',
    content: {
      msgtype,
      body,
      media: media ? { name: 'f', mimeType: 'application/octet-stream', kind: 'file', ...media } : undefined,
    },
    reactions: [],
  } as unknown as MatrixTimelineEvent;
  return {
    kind: 'message',
    key: '$e',
    event,
    position: 'single',
    showSenderName,
    showAvatar: false,
    hasTail: true,
  };
}

const photo = (width: number, height: number, body = '') =>
  message('m.image', { kind: 'image', width, height }, { body });
const video = (width?: number, height?: number) =>
  message('m.video', { kind: 'video', width, height });

describe('estimateTimelineItemSize', () => {
  it('guesses a photo from its own dimensions, as drawn in a wide window', () => {
    expect(estimateTimelineItemSize(photo(900, 1600), DESKTOP)).toBe(444);
    expect(estimateTimelineItemSize(photo(1000, 1000), DESKTOP)).toBe(416);
    expect(estimateTimelineItemSize(photo(3000, 700), DESKTOP)).toBe(120);
    expect(estimateTimelineItemSize(photo(600, 3000), DESKTOP)).toBe(444);
    expect(estimateTimelineItemSize(photo(200, 150), DESKTOP)).toBe(174);
  });

  it('shrinks a photo with the narrower bubble on a phone', () => {
    expect(estimateTimelineItemSize(photo(1600, 1000), PHONE)).toBe(192);
    expect(estimateTimelineItemSize(photo(1000, 1000), PHONE)).toBe(292);
    expect(estimateTimelineItemSize(photo(3000, 700), PHONE)).toBe(90);
    expect(estimateTimelineItemSize(photo(900, 1600), PHONE)).toBe(444);
  });

  it('adds the caption, and widens a small photo to the captioned bubble', () => {
    expect(estimateTimelineItemSize(photo(1600, 1000, 'A caption'), DESKTOP)).toBe(301);
    expect(estimateTimelineItemSize(photo(200, 150, 'A caption'), DESKTOP)).toBe(230);
  });

  it('adds the sender name shown above a photo in a group', () => {
    const named = message('m.image', { kind: 'image', width: 1000, height: 1000 }, { showSenderName: true });
    expect(estimateTimelineItemSize(named, DESKTOP)).toBe(436);
  });

  it('guesses a video from its aspect ratio, within the card limits', () => {
    expect(estimateTimelineItemSize(video(1920, 1080), DESKTOP)).toBe(245);
    expect(estimateTimelineItemSize(video(1080, 1920), DESKTOP)).toBe(402);
    expect(estimateTimelineItemSize(video(), DESKTOP)).toBe(245);
    expect(estimateTimelineItemSize(video(1920, 1080), PHONE)).toBe(193);
  });

  it('knows the fixed-size cards', () => {
    const note = message('m.video', { kind: 'video', width: 480, height: 480, isVideoNote: true });
    const voice = message('m.audio', { kind: 'audio', isVoice: true });
    const track = message('m.audio', { kind: 'audio' });
    const file = message('m.file', { kind: 'file' });
    expect(estimateTimelineItemSize(note, PHONE)).toBe(226);
    expect(estimateTimelineItemSize(voice, PHONE)).toBe(87);
    expect(estimateTimelineItemSize(track, PHONE)).toBe(93);
    expect(estimateTimelineItemSize(file, DESKTOP)).toBe(119);
  });

  it('falls back to a middle size for a photo without dimensions', () => {
    const unknown = message('m.image', { kind: 'image' });
    expect(estimateTimelineItemSize(unknown, DESKTOP)).toBe(268);
  });

  it('leaves less room between messages in the middle of a group', () => {
    const middle = { ...photo(1000, 1000), position: 'middle' as const };
    expect(estimateTimelineItemSize(middle, DESKTOP)).toBe(410);
  });
});
