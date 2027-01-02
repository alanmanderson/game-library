import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { io, type Socket } from 'socket.io-client';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApplication } from '../server/app';
import { createRoom } from '../server/game';
import { RoomStore } from '../server/store';
import type {
  ClientToServerEvents,
  Credentials,
  Reply,
  RoomView,
  ServerToClientEvents,
  GameAction,
} from '../shared/types';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;
let app: Awaited<ReturnType<typeof createApplication>>;
let url: string;
let clients: Client[];

beforeEach(async () => {
  app = await createApplication({ production: true, database: ':memory:' });
  await new Promise<void>((resolve) => app.http.listen(0, '127.0.0.1', resolve));
  const address = app.http.address();
  if (!address || typeof address === 'string') throw new Error('No test port');
  url = `http://127.0.0.1:${address.port}`;
  clients = [];
});

afterEach(async () => {
  clients.forEach((client) => client.disconnect());
  await app.close();
});

function connected() {
  return new Promise<Client>((resolve, reject) => {
    const client: Client = io(url, { transports: ['websocket'], reconnection: false });
    clients.push(client);
    client.on('connect', () => resolve(client));
    client.on('connect_error', reject);
  });
}

function create(client: Client) {
  return new Promise<Reply<{ credentials: Credentials; state: RoomView }>>((resolve) =>
    client.emit('create', { name: 'Fox' }, resolve),
  );
}

function joinRoom(client: Client, code: string) {
  return new Promise<Reply<{ credentials: Credentials; state: RoomView }>>((resolve) =>
    client.emit('join', { name: 'Owl', code }, resolve),
  );
}

function assertOk<T>(reply: Reply<T>): T {
  if (!reply.ok) throw new Error(reply.error);
  return reply.data;
}

function action(client: Client, code: string, action: GameAction) {
  return new Promise<Reply>((resolve) =>
    client.emit('action', { revision: app.store.get(code)!.revision, action }, resolve),
  );
}

describe('authoritative multiplayer rooms', () => {
  it('shares campaign progress, rejects locked cities, and resumes a win in a new room', async () => {
    const a = await connected();
    const owner = assertOk(await create(a));
    const code = owner.credentials.code;
    const b = await connected();
    assertOk(await joinRoom(b, code));
    const campaignState = new Promise<RoomView>((resolve) => b.once('state', resolve));
    assertOk(await action(a, code, { type: 'campaign', operation: 'create' }));
    const shared = await campaignState;
    expect(shared.campaign?.completed).toEqual([]);
    const campaignCode = shared.campaign!.code;
    expect(campaignCode).toHaveLength(8);
    expect(await action(b, code, { type: 'campaign', operation: 'create' })).toMatchObject({
      ok: false,
    });
    expect(app.store.campaignCount()).toBe(1);
    expect(
      await action(a, code, {
        type: 'settings',
        settings: {
          difficulty: 'mission',
          missionId: 'cairo',
          turns: 9,
          bystanders: 5,
        },
      }),
    ).toMatchObject({ ok: false });
    expect(
      await action(a, code, { type: 'campaign', operation: 'join', code: 'ZZZZZZZZ' }),
    ).toMatchObject({ ok: false });
    expect(app.store.get(code)?.campaignCode).toBe(campaignCode);
    assertOk(await action(a, code, { type: 'start', firstGiver: 0 }));
    const fixture = app.store.get(code)!;
    const last = fixture.keys[0].findIndex((role) => role === 'agent');
    fixture.cards.forEach((card, index) => {
      card.found =
        index !== last &&
        (fixture.keys[0][index] === 'agent' || fixture.keys[1][index] === 'agent');
    });
    app.store.save(fixture);
    assertOk(await action(a, code, { type: 'clue', word: 'Together', count: 1 }));
    const wonState = new Promise<RoomView>((resolve) => {
      const onState = (state: RoomView) => {
        if (state.phase !== 'won') return;
        b.off('state', onState);
        resolve(state);
      };
      b.on('state', onState);
    });
    assertOk(await action(b, code, { type: 'guess', index: last }));
    expect((await wonState).campaign?.completed).toEqual(['prague']);
    const fresh = await connected();
    const freshRoom = assertOk(await create(fresh));
    assertOk(
      await action(fresh, freshRoom.credentials.code, {
        type: 'campaign',
        operation: 'join',
        code: campaignCode.toLowerCase(),
      }),
    );
    assertOk(
      await action(fresh, freshRoom.credentials.code, {
        type: 'settings',
        settings: {
          difficulty: 'mission',
          missionId: 'cairo',
          turns: 11,
          bystanders: 11,
        },
      }),
    );
    expect(app.store.get(freshRoom.credentials.code)?.settings).toMatchObject({
      turns: 9,
      bystanders: 5,
    });
  });

  it('joins two private seats, rejects a third, and restores the original seat', async () => {
    const a = await connected();
    const owner = assertOk(await create(a));
    const b = await connected();
    const partner = assertOk(await joinRoom(b, owner.credentials.code));
    expect(partner.state.me).toBe(1);
    expect(partner.state.players.map((p) => p?.online)).toEqual([true, true]);
    const third = await connected();
    expect(await joinRoom(third, owner.credentials.code)).toMatchObject({ ok: false });
    const badResume = await new Promise<Reply<RoomView>>((resolve) =>
      third.emit('resume', { ...owner.credentials, token: '0'.repeat(64) }, resolve),
    );
    expect(badResume).toMatchObject({ ok: false, code: 'SESSION_EXPIRED' });
    a.disconnect();
    const resumed = assertOk(
      await new Promise<Reply<RoomView>>((resolve) =>
        third.emit('resume', owner.credentials, resolve),
      ),
    );
    expect(resumed.me).toBe(0);
    expect(resumed.players[0]?.name).toBe('Fox');
    expect(app.store.get(owner.credentials.code)?.players[0].tokenHash).not.toBe(
      owner.credentials.token,
    );
  });

  it('broadcasts different keys, rejects stale actions, and persists gameplay', async () => {
    const a = await connected();
    const owner = assertOk(await create(a));
    const b = await connected();
    const partner = assertOk(await joinRoom(b, owner.credentials.code));
    const stateA = new Promise<RoomView>((resolve) => a.once('state', resolve));
    const stateB = new Promise<RoomView>((resolve) => b.once('state', resolve));
    const start = await new Promise<Reply>((resolve) =>
      a.emit(
        'action',
        { revision: partner.state.revision, action: { type: 'start', firstGiver: 0 } },
        resolve,
      ),
    );
    expect(start.ok).toBe(true);
    const [viewA, viewB] = await Promise.all([stateA, stateB]);
    expect(viewA.cards.map((c) => c.myRole)).not.toEqual(viewB.cards.map((c) => c.myRole));
    expect(viewA.cards.every((c) => !('otherRole' in c))).toBe(true);
    expect(JSON.stringify(viewB)).not.toContain('token');
    const stale = await new Promise<Reply>((resolve) =>
      a.emit(
        'action',
        { revision: 0, action: { type: 'clue', word: 'Together', count: 2 } },
        resolve,
      ),
    );
    expect(stale.ok).toBe(false);
    assertOk(
      await new Promise<Reply>((resolve) =>
        a.emit(
          'action',
          { revision: viewA.revision, action: { type: 'clue', word: 'Together', count: 2 } },
          resolve,
        ),
      ),
    );
    expect(app.store.get(owner.credentials.code)?.clue?.word).toBe('Together');
    const res = await fetch(`${url}/health`);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('rejects malformed input and leaves rooms unchanged', async () => {
    const client = await connected();
    const bad = await new Promise<Reply<unknown>>((resolve) =>
      client.emit('create', { name: '' }, resolve),
    );
    expect(bad.ok).toBe(false);
    expect(app.store.count()).toBe(0);
    const missing = await joinRoom(client, 'ABC234');
    expect(missing).toMatchObject({
      ok: false,
      error: 'Room not found. Check the code with your partner.',
    });
    const unauthorized = await new Promise<Reply>((resolve) =>
      client.emit('action', { revision: 0, action: { type: 'start', firstGiver: 0 } }, resolve),
    );
    expect(unauthorized.ok).toBe(false);
  });

  it('rejects an unexpected browser origin', async () => {
    const client = io(url, {
      transports: ['websocket'],
      reconnection: false,
      extraHeaders: { Origin: 'https://unrelated.example' },
    });
    clients.push(client);
    await new Promise<void>((resolve, reject) => {
      client.on('connect_error', () => resolve());
      client.on('connect', () => reject(new Error('Unexpected origin was accepted')));
    });
  });
});

it('preserves saved rooms across storage restarts and expires abandoned rooms', () => {
  const directory = mkdtempSync(join(tmpdir(), 'duet-store-test-'));
  const path = join(directory, 'rooms.sqlite');
  let store = new RoomStore(path);
  try {
    const room = createRoom('ABC234', 'Fox', 'hashed-token');
    store.save(room);
    store.close();
    store = new RoomStore(path);
    expect(store.get(room.code)).toEqual(room);
    room.updatedAt = Date.now() - 31 * 24 * 60 * 60 * 1000;
    store.save(room);
    expect(store.get(room.code)).toBeNull();
    store.prune();
    expect(store.count()).toBe(0);
  } finally {
    store.close();
    rmSync(directory, { recursive: true });
  }
});
