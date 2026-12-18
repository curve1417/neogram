// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventId, RoomId } from '../types/matrix';
import type { MatrixSession } from './sessionStorage';

// A stand-in for matrix-js-sdk: the client records what it is asked, the IndexedDB store records
// how it was made. What start() needs from the SDK's event enums is only their names
const sdk = vi.hoisted(() => {
  const clients: Array<Record<string, ReturnType<typeof vi.fn>>> = [];
  const stores: Array<{ opts: Record<string, unknown>; startup: ReturnType<typeof vi.fn> }> = [];
  const state = { storeStartupFails: false, cryptoFails: false };
  // The chat of the sending tests: its local copies of sent messages, by transaction id
  const localCopies = new Map<string, { status: string; getId: () => string }>();
  const names = (...keys: string[]) => Object.fromEntries(keys.map((k) => [k, k]));
  return {
    clients,
    stores,
    state,
    localCopies,
    module: {
      createClient: vi.fn((opts: Record<string, unknown>) => {
        const client = {
          opts: vi.fn(() => opts),
          on: vi.fn(),
          initRustCrypto: vi.fn(async () => {
            if (state.cryptoFails) throw new Error('no key store');
          }),
          startClient: vi.fn(async () => {}),
          stopClient: vi.fn(),
          removeAllListeners: vi.fn(),
          clearStores: vi.fn(async () => {}),
          makeTxnId: vi.fn(() => 'txn1'),
          // Like matrix-js-sdk: the local copy is in the chat before the server answers
          sendEvent: vi.fn(async (_roomId: string, _type: string, _content: unknown, txnId: string) => {
            localCopies.set(txnId, { status: 'sending', getId: () => `~!room:${txnId}` });
            return { event_id: '$sent' };
          }),
          getRoom: vi.fn(() => ({
            getEventForTxnId: (txnId: string) => localCopies.get(txnId),
            findEventById: (id: string) => [...localCopies.values()].find((ev) => ev.getId() === id),
            getLiveTimeline: () => ({ getEvents: () => [...localCopies.values()] }),
          })),
          resendEvent: vi.fn(async () => ({ event_id: '$sent' })),
          cancelPendingEvent: vi.fn(),
        };
        clients.push(client);
        return client;
      }),
      IndexedDBStore: vi.fn(function (this: unknown, opts: Record<string, unknown>) {
        const store = {
          opts,
          startup: vi.fn(async () => {
            if (state.storeStartupFails) throw new Error('blocked');
          }),
          save: vi.fn(async () => {}),
        };
        stores.push(store);
        return store;
      }),
      BeaconEvent: names('New', 'Update', 'LivenessChange', 'LocationUpdate', 'Destroy'),
      ClientEvent: names('Sync', 'AccountData'),
      RoomEvent: names('Timeline', 'Redaction', 'Name', 'Receipt', 'AccountData', 'MyMembership', 'LocalEchoUpdated'),
      RoomStateEvent: names('Events'),
      RoomMemberEvent: names('Typing'),
      MatrixEventEvent: names('Decrypted'),
      UserEvent: names('Presence'),
      EventStatus: { NOT_SENT: 'not_sent', SENDING: 'sending', ENCRYPTING: 'encrypting', QUEUED: 'queued', SENT: 'sent', CANCELLED: 'cancelled' },
    },
  };
});

vi.mock('matrix-js-sdk', () => sdk.module);
vi.mock('matrix-js-sdk/lib/crypto-api/index.js', () => ({
  CryptoEvent: {
    VerificationRequestReceived: 'VerificationRequestReceived',
    UserTrustStatusChanged: 'UserTrustStatusChanged',
    KeyBackupStatus: 'KeyBackupStatus',
    KeysChanged: 'KeysChanged',
  },
}));

const { MatrixJsSdkAdapter } = await import('./matrixJsSdkAdapter');
const { MessageNotSentError } = await import('./sendFailure');

const session: MatrixSession = {
  baseUrl: 'https://matrix.example.org',
  serverName: 'example.org',
  userId: '@alice:example.org',
  accessToken: 'token',
  deviceId: 'DEVICE1',
  specVersions: ['v1.11'],
  loggedInAt: 0,
};

beforeEach(() => {
  sdk.clients.length = 0;
  sdk.stores.length = 0;
  sdk.state.storeStartupFails = false;
  sdk.state.cryptoFails = false;
  sdk.localCopies.clear();
  vi.clearAllMocks();
  // jsdom has no IndexedDB; the stand-in store never touches it, the adapter only checks it is there
  vi.stubGlobal('indexedDB', {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MatrixJsSdkAdapter on this device', () => {
  it('keeps the sync in IndexedDB under the device, so a restart does not fetch everything again', async () => {
    const adapter = new MatrixJsSdkAdapter(session);
    await adapter.start();

    expect(sdk.stores).toHaveLength(1);
    expect(sdk.stores[0].opts.dbName).toBe('neogram-sync-DEVICE1');
    expect(sdk.stores[0].startup).toHaveBeenCalled();
    expect(sdk.module.createClient).toHaveBeenCalledTimes(1);
    expect(sdk.module.createClient.mock.calls[0][0].store).toBe(sdk.stores[0]);
    expect(sdk.clients[0].startClient).toHaveBeenCalled();
    adapter.stop();
  });

  it('syncs from scratch with a client of its own when the stored sync cannot be opened', async () => {
    sdk.state.storeStartupFails = true;
    const adapter = new MatrixJsSdkAdapter(session);
    await adapter.start();

    expect(sdk.module.createClient).toHaveBeenCalledTimes(2);
    expect(sdk.module.createClient.mock.calls[1][0].store).toBeUndefined();
    expect(sdk.clients[0].startClient).not.toHaveBeenCalled();
    expect(sdk.clients[1].startClient).toHaveBeenCalled();
    adapter.stop();
  });

  // Keys held in memory only would be new on every start under the same device ID
  it('runs without encryption rather than with keys that are not stored', async () => {
    sdk.state.cryptoFails = true;
    const adapter = new MatrixJsSdkAdapter(session);
    await adapter.start();

    const crypto = sdk.clients[0].initRustCrypto;
    expect(crypto).toHaveBeenCalledTimes(1);
    expect(crypto).toHaveBeenCalledWith({ useIndexedDB: true, cryptoDatabasePrefix: 'neogram-crypto-DEVICE1' });
    expect(adapter.getSnapshot().cryptoReady).toBe(false);
    adapter.stop();
  });

  it('deletes the stored sync, the encryption keys and the media cache when signing out', async () => {
    const deleteCache = vi.fn(async () => true);
    vi.stubGlobal('caches', { open: vi.fn(async () => ({ keys: async () => [] })), delete: deleteCache });
    const adapter = new MatrixJsSdkAdapter(session);
    await adapter.start();
    await adapter.deleteLocalData();

    expect(deleteCache).toHaveBeenCalledWith('neogram-media');
    const client = sdk.clients[0];
    expect(client.stopClient).toHaveBeenCalled();
    expect(client.clearStores).toHaveBeenCalledWith({ cryptoDatabasePrefix: 'neogram-crypto-DEVICE1' });
    // Stopped before clearing: the SDK refuses to clear the stores of a running client
    expect(client.stopClient.mock.invocationCallOrder[0]).toBeLessThan(client.clearStores.mock.invocationCallOrder[0]);
  });
});

describe('MatrixJsSdkAdapter sending', () => {
  const room: RoomId = '!room:example.org';
  // matrix-js-sdk's local ids start with ~, not $: the adapter passes them on as they are
  const localId = (txnId: string) => `~!room:${txnId}` as unknown as EventId;
  const text = { roomId: room, content: { msgtype: 'm.text' as const, body: 'Hi' } };

  it('says a message stays in the chat as not sent when the server refuses it after its local copy', async () => {
    const adapter = new MatrixJsSdkAdapter(session);
    await adapter.start();
    sdk.clients[0].sendEvent.mockImplementationOnce(async (_r: string, _t: string, _c: unknown, txnId: string) => {
      sdk.localCopies.set(txnId, { status: 'not_sent', getId: () => `~!room:${txnId}` });
      throw new Error('Connection lost');
    });

    const sent = adapter.sendMessage(text);
    await expect(sent).rejects.toBeInstanceOf(MessageNotSentError);
    await expect(sent).rejects.toThrow('Connection lost');
    adapter.stop();
  });

  it('passes on an error from before there was a local copy, so the text can be given back', async () => {
    const adapter = new MatrixJsSdkAdapter(session);
    await adapter.start();
    sdk.clients[0].sendEvent.mockRejectedValueOnce(new Error('Not connected'));

    const sent = adapter.sendMessage(text);
    await expect(sent).rejects.toThrow('Not connected');
    await expect(sent).rejects.not.toBeInstanceOf(MessageNotSentError);
    adapter.stop();
  });

  it('sends a not-sent message again, or throws it away, and leaves others alone', async () => {
    const adapter = new MatrixJsSdkAdapter(session);
    await adapter.start();
    const client = sdk.clients[0];
    const failed = { status: 'not_sent', getId: () => '~!room:txn9' };
    const onItsWay = { status: 'sending', getId: () => '~!room:txn8' };
    sdk.localCopies.set('txn9', failed);
    sdk.localCopies.set('txn8', onItsWay);

    await adapter.resendMessage(room, localId('txn9'));
    expect(client.resendEvent).toHaveBeenCalledWith(failed, expect.anything());
    await adapter.resendMessage(room, localId('txn8'));
    expect(client.resendEvent).toHaveBeenCalledTimes(1);

    await adapter.discardMessage(room, localId('txn8'));
    expect(client.cancelPendingEvent).not.toHaveBeenCalled();
    await adapter.discardMessage(room, localId('txn9'));
    expect(client.cancelPendingEvent).toHaveBeenCalledWith(failed);
    adapter.stop();
  });
});
