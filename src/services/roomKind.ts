import type { RoomKind, UserId } from '../types/matrix';

export interface RoomKindInput {
  myUserId: UserId;
  /** Everyone who has joined, the signed-in user included */
  memberIds: UserId[];
  /** The joined members without the bridge bot, if the room is bridged */
  humanMemberIds: UserId[];
  /** The room is listed in the account's `m.direct` data */
  inDirectList: boolean;
  /** The signed-in user was invited with `is_direct: true` */
  invitedAsDirect: boolean;
  /** The room has a name of its own (`m.room.name`), so someone made it a group on purpose */
  hasOwnName: boolean;
  /** The room is a bridged portal, from `m.bridge` or from its bridged members */
  bridged: boolean;
  canSend: boolean;
}

/**
 * Which kind of chat a joined room is. Like Element, a room is a direct chat when the account says
 * so (`m.direct`, or an invite with `is_direct`). Two people alone count as a direct chat only when
 * the room has no name of its own, or is a bridged portal, whose direct chats are often missing from
 * `m.direct`. A group of two that someone named stays a group, with its own name and picture.
 */
export function classifyRoomKind(input: RoomKindInput): RoomKind {
  const { myUserId, memberIds, humanMemberIds } = input;
  if (memberIds.length === 1 && memberIds[0] === myUserId) return 'saved';
  const twoPeople = humanMemberIds.length === 2;
  const isDm =
    input.inDirectList ||
    input.invitedAsDirect ||
    (twoPeople && (!input.hasOwnName || input.bridged));
  if (isDm) return 'dm';
  return input.canSend ? 'group' : 'channel';
}
