/**
 * Replacing the account's encryption identity uploads new cross-signing keys, and homeservers ask the
 * user to confirm that first (user-interactive auth): with the account password, or, on servers that
 * sign in through the browser (matrix.org and others with Matrix Authentication Service), by approving
 * it on the account page. These errors tell the dialog which of the two to ask for.
 */

/** The server wants the account password, and none was given */
export class AccountPasswordRequiredError extends Error {
  constructor() {
    super('Enter your account password to reset your encryption identity.');
    this.name = 'AccountPasswordRequiredError';
  }
}

/** The server wants the reset approved on its account page first */
export class AccountApprovalRequiredError extends Error {
  readonly approvalUrl: string;
  constructor(approvalUrl: string) {
    super('Approve the reset on your account page, then continue.');
    this.name = 'AccountApprovalRequiredError';
    this.approvalUrl = approvalUrl;
  }
}

export interface UiaChallenge {
  session?: string;
  /** Every stage of every flow the server offers */
  stages: string[];
  params: Record<string, Record<string, unknown>>;
}

/** The user-interactive auth challenge in a 401 answer, or null when the error is something else */
export function readUiaChallenge(err: unknown): UiaChallenge | null {
  const e = err as { httpStatus?: number; data?: Record<string, unknown> } | null;
  const data = e?.data;
  if (e?.httpStatus !== 401 || !data || !Array.isArray(data.flows)) return null;
  const stages = (data.flows as Array<{ stages?: unknown }>).flatMap((f) =>
    Array.isArray(f.stages) ? f.stages.filter((s): s is string => typeof s === 'string') : []
  );
  return {
    session: typeof data.session === 'string' ? data.session : undefined,
    stages,
    params: (data.params as Record<string, Record<string, unknown>> | undefined) ?? {},
  };
}

/** MSC4312's `m.oauth` stage, and the unstable name older servers still send */
const APPROVAL_STAGES = ['m.oauth', 'org.matrix.cross_signing_reset'];

/** Where the user approves the reset, when that is how the server wants it confirmed */
export function approvalUrlOf(challenge: UiaChallenge): string | null {
  for (const stage of APPROVAL_STAGES) {
    const url = challenge.params[stage]?.url;
    if (challenge.stages.includes(stage) && typeof url === 'string') return url;
  }
  return null;
}
