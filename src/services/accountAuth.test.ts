import { describe, expect, it } from 'vitest';
import { approvalUrlOf, readUiaChallenge } from './accountAuth';

function uiaError(data: Record<string, unknown>, httpStatus = 401) {
  return Object.assign(new Error('Unauthorized'), { httpStatus, data });
}

describe('readUiaChallenge', () => {
  it('reads the session and every stage of a 401 challenge', () => {
    const challenge = readUiaChallenge(
      uiaError({
        session: 'abc',
        flows: [{ stages: ['m.login.password'] }, { stages: ['m.login.sso'] }],
      })
    );
    expect(challenge).toEqual({ session: 'abc', stages: ['m.login.password', 'm.login.sso'], params: {} });
  });

  it('ignores errors that are no challenge', () => {
    expect(readUiaChallenge(uiaError({ errcode: 'M_UNKNOWN' }, 400))).toBeNull();
    expect(readUiaChallenge(uiaError({ errcode: 'M_MISSING_TOKEN' }))).toBeNull();
    expect(readUiaChallenge(new Error('offline'))).toBeNull();
  });
});

describe('approvalUrlOf', () => {
  it('finds the account page for the m.oauth stage and its unstable name', () => {
    for (const stage of ['m.oauth', 'org.matrix.cross_signing_reset']) {
      const challenge = readUiaChallenge(
        uiaError({
          session: 's',
          flows: [{ stages: [stage] }],
          params: { [stage]: { url: 'https://account.example.org/reset' } },
        })
      );
      expect(challenge && approvalUrlOf(challenge)).toBe('https://account.example.org/reset');
    }
  });

  it('has none when the server wants the password', () => {
    const challenge = readUiaChallenge(uiaError({ flows: [{ stages: ['m.login.password'] }] }));
    expect(challenge && approvalUrlOf(challenge)).toBeNull();
  });
});
