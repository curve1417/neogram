import { describe, expect, it } from 'vitest';
import type { UserId } from '../types/matrix';
import { classifyRoomKind, type RoomKindInput } from './roomKind';

const me = '@me:example.org' as UserId;
const anna = '@anna:example.org' as UserId;
const ben = '@ben:example.org' as UserId;
const bot = '@telegrambot:example.org' as UserId;

function kind(overrides: Partial<RoomKindInput>) {
  return classifyRoomKind({
    myUserId: me,
    memberIds: [me, anna],
    humanMemberIds: [me, anna],
    inDirectList: false,
    invitedAsDirect: false,
    hasOwnName: false,
    bridged: false,
    canSend: true,
    ...overrides,
  });
}

describe('classifyRoomKind', () => {
  it('keeps a named group of two people a group', () => {
    expect(kind({ hasOwnName: true })).toBe('group');
  });

  it('treats two people without a room name as a direct chat', () => {
    expect(kind({})).toBe('dm');
  });

  it('trusts m.direct and is_direct even when the room has a name', () => {
    expect(kind({ hasOwnName: true, inDirectList: true })).toBe('dm');
    expect(kind({ hasOwnName: true, invitedAsDirect: true })).toBe('dm');
  });

  it('keeps a named bridged chat with one other person a direct chat', () => {
    expect(
      kind({
        memberIds: [me, anna, bot],
        humanMemberIds: [me, anna],
        hasOwnName: true,
        bridged: true,
      })
    ).toBe('dm');
  });

  it('sorts the rest into saved messages, groups and channels', () => {
    expect(kind({ memberIds: [me], humanMemberIds: [me] })).toBe('saved');
    expect(kind({ memberIds: [me, anna, ben], humanMemberIds: [me, anna, ben] })).toBe('group');
    expect(
      kind({ memberIds: [me, anna, ben], humanMemberIds: [me, anna, ben], canSend: false })
    ).toBe('channel');
  });
});
