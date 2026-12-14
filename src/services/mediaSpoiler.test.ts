import { describe, expect, it } from 'vitest';
import { isMediaSpoiler, MSC4193_SPOILER_KEY, spoilerContentKeys } from './mediaSpoiler';

describe('media spoilers', () => {
  it('sends the MSC4193 key that Cinny reads, next to the mautrix and Neogram keys', () => {
    expect(spoilerContentKeys()).toEqual({
      'page.codeberg.everypizza.msc4193.spoiler': true,
      'fi.mau.spoiler': true,
      'org.neogram.spoiler': true,
    });
  });

  it('recognises a spoiler from Cinny or the Discord bridge (MSC4193)', () => {
    expect(isMediaSpoiler({ msgtype: 'm.image', [MSC4193_SPOILER_KEY]: true })).toBe(true);
  });

  it('recognises the stable MSC4193 key, an object with a reason', () => {
    expect(isMediaSpoiler({ msgtype: 'm.image', 'm.spoiler': { reason: 'ending' } })).toBe(true);
    expect(isMediaSpoiler({ msgtype: 'm.image', 'm.spoiler': {} })).toBe(true);
  });

  it('recognises the mautrix, Neogram and older keys, in the content or in info', () => {
    expect(isMediaSpoiler({ 'fi.mau.spoiler': true })).toBe(true);
    expect(isMediaSpoiler({ 'org.neogram.spoiler': true })).toBe(true);
    expect(isMediaSpoiler({ 'xyz.amorgan.spoiler': true })).toBe(true);
    expect(isMediaSpoiler({}, { 'fi.mau.spoiler': true })).toBe(true);
  });

  it('shows media as it is when no key marks it, or Cinny marks it false', () => {
    expect(isMediaSpoiler({ msgtype: 'm.image', body: 'photo.jpg' })).toBe(false);
    expect(isMediaSpoiler({ msgtype: 'm.image', [MSC4193_SPOILER_KEY]: false })).toBe(false);
    expect(isMediaSpoiler({ msgtype: 'm.image' }, { mimetype: 'image/png' })).toBe(false);
  });
});
