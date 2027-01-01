import express from 'express';
import helmet from 'helmet';
import { createServer } from 'node:http';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { resolve } from 'node:path';
import { Server, type Socket } from 'socket.io';
import { applyAction, createRoom, roomView, RuleError, type Room } from './game.js';
import { RoomStore } from './store.js';
import { createErrorLogger } from './logservice.js';
import type {
  Campaign,
  ClientToServerEvents,
  ServerToClientEvents,
  Seat,
  Reply,
} from '../shared/types.js';

type Binding = { code?: string; seat?: Seat };
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, never, Binding>;
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

function validName(value: unknown): string {
  if (typeof value !== 'string') throw new RuleError('Enter your first name or a callsign.');
  const name = value.trim().replace(/\s+/g, ' ');
  if (!name || name.length > 24 || /[\p{C}]/u.test(name)) {
    throw new RuleError('Use a name between 1 and 24 characters.');
  }
  return name;
}

function validCode(value: unknown): string {
  if (typeof value !== 'string') throw new RuleError('Enter a six-character room code.');
  const code = value.trim().toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) throw new RuleError('Enter a six-character room code.');
  return code;
}

export async function createApplication(
  options: {
    database?: string;
    production?: boolean;
    publicOrigin?: string;
  } = {},
) {
  const app = express();
  const logger = createErrorLogger();
  const http = createServer(app);
  const store = new RoomStore(
    options.database ?? process.env.DATABASE_PATH ?? './data/duet.sqlite',
  );
  const production = options.production ?? process.env.NODE_ENV === 'production';
  const publicOrigin = options.publicOrigin ?? process.env.PUBLIC_ORIGIN;
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: production
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: ["'self'", 'data:'],
              connectSrc: ["'self'"],
              upgradeInsecureRequests: null,
            },
          }
        : false,
      strictTransportSecurity: production ? undefined : false,
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.get('/health', (_req, res) => res.json({ status: 'ok' }));
  app.get('/api/version', (_req, res) =>
    res.json({ commit: process.env.GIT_SHA ?? 'development' }),
  );

  const io = new Server<ClientToServerEvents, ServerToClientEvents, never, Binding>(http, {
    maxHttpBufferSize: 16_384,
    allowRequest: (request, callback) => {
      const origin = request.headers.origin;
      let allowed = !origin;
      try {
        if (origin) {
          allowed = publicOrigin
            ? origin === new URL(publicOrigin).origin
            : new URL(origin).host === request.headers.host;
        }
      } catch {
        allowed = false;
      }
      callback(null, allowed);
    },
  });
  const presence = new Map<string, [Set<string>, Set<string>]>();
  const attempts = new Map<string, { count: number; since: number }>();

  function rateLimit(socket: GameSocket) {
    const ip = socket.handshake.address;
    const now = Date.now();
    const entry = attempts.get(ip) ?? { count: 0, since: now };
    if (now - entry.since > 60_000) {
      entry.count = 0;
      entry.since = now;
    }
    entry.count++;
    attempts.set(ip, entry);
    if (entry.count > 180) throw new RuleError('Too many requests. Please wait a minute.');
  }

  function online(code: string): [boolean, boolean] {
    const seats = presence.get(code);
    return [!!seats?.[0].size, !!seats?.[1].size];
  }

  function publish(room: Room) {
    const seats = presence.get(room.code);
    if (!seats) return;
    for (const seat of [0, 1] as const) {
      const state = view(room, seat);
      for (const id of seats[seat]) io.sockets.sockets.get(id)?.emit('state', state);
    }
  }

  function view(room: Room, seat: Seat) {
    return roomView(
      room,
      seat,
      online(room.code),
      room.campaignCode ? store.getCampaign(room.campaignCode) : null,
    );
  }

  function unbind(socket: GameSocket) {
    const { code, seat } = socket.data;
    if (code !== undefined && seat !== undefined) {
      const seats = presence.get(code);
      seats?.[seat].delete(socket.id);
      if (seats && !seats[0].size && !seats[1].size) presence.delete(code);
      const room = store.get(code);
      if (room) publish(room);
    }
    socket.data = {};
  }

  function bind(socket: GameSocket, room: Room, seat: Seat) {
    unbind(socket);
    socket.data = { code: room.code, seat };
    const seats = presence.get(room.code) ?? [new Set<string>(), new Set<string>()];
    seats[seat].add(socket.id);
    presence.set(room.code, seats);
    publish(room);
  }

  function respond<T>(callback: ((reply: Reply<T>) => void) | undefined, operation: () => T) {
    if (typeof callback !== 'function') return;
    try {
      callback({ ok: true, data: operation() });
    } catch (error) {
      if (!(error instanceof RuleError)) {
        console.error('Room operation failed:', error);
        logger.error(error);
      }
      callback({
        ok: false,
        error:
          error instanceof RuleError ? error.message : 'Something went wrong. Please try again.',
        ...(error instanceof SessionError ? { code: 'SESSION_EXPIRED' as const } : {}),
      });
    }
  }

  class SessionError extends RuleError {}

  io.on('connection', (socket) => {
    socket.on('create', (input, callback) =>
      respond(callback, () => {
        rateLimit(socket);
        const name = validName(input?.name);
        if (socket.data.code) throw new RuleError('You are already in a room.');
        if (store.count() >= 2_000) throw new RuleError('All rooms are busy. Try again later.');
        let code: string;
        do {
          code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
        } while (store.get(code));
        const token = randomBytes(32).toString('hex');
        const room = createRoom(code, name, hash(token));
        store.save(room);
        bind(socket, room, 0);
        return { credentials: { code, token }, state: view(room, 0) };
      }),
    );
    socket.on('join', (input, callback) =>
      respond(callback, () => {
        rateLimit(socket);
        const code = validCode(input?.code);
        const name = validName(input?.name);
        if (socket.data.code) throw new RuleError('You are already in a room.');
        const room = store.get(code);
        if (!room) throw new RuleError('Room not found. Check the code with your partner.');
        if (room.players[1]) {
          throw new RuleError(
            'This room already has two players. Reopen it on your original browser.',
          );
        }
        const token = randomBytes(32).toString('hex');
        room.players[1] = { name, tokenHash: hash(token) };
        room.updatedAt = Date.now();
        room.revision++;
        store.save(room);
        bind(socket, room, 1);
        return { credentials: { code, token }, state: view(room, 1) };
      }),
    );
    socket.on('resume', (input, callback) =>
      respond(callback, () => {
        rateLimit(socket);
        const code = validCode(input?.code);
        if (typeof input?.token !== 'string' || !/^[a-f0-9]{64}$/.test(input.token)) {
          throw new SessionError('This saved seat is no longer available.');
        }
        const room = store.get(code);
        if (!room) throw new SessionError('This room expired. Start a new mission.');
        const tokenHash = Buffer.from(hash(input.token), 'hex');
        const seat = room.players.findIndex(
          (player) => player && timingSafeEqual(Buffer.from(player.tokenHash, 'hex'), tokenHash),
        );
        if (seat !== 0 && seat !== 1)
          throw new SessionError('This saved seat is no longer available.');
        room.updatedAt = Date.now();
        store.save(room);
        bind(socket, room, seat);
        return view(room, seat);
      }),
    );
    socket.on('action', (input, callback) =>
      respond(callback, () => {
        rateLimit(socket);
        const { code, seat } = socket.data;
        if (code === undefined || seat === undefined) {
          throw new RuleError('Reconnect to your room before playing.');
        }
        const room = store.get(code);
        if (!room) throw new SessionError('This room expired. Start a new mission.');
        const action = input?.action;
        let campaign = room.campaignCode ? store.getCampaign(room.campaignCode) : null;
        let newCampaign: Campaign | undefined;
        if (action?.type === 'campaign' && action.operation === 'create') {
          if (store.campaignCount() >= 2_000) {
            throw new RuleError('All campaign slots are busy. Continue an existing campaign.');
          }
          let campaignCode: string;
          do {
            campaignCode = Array.from(
              { length: 8 },
              () => alphabet[randomInt(alphabet.length)],
            ).join('');
          } while (store.getCampaign(campaignCode));
          campaign = newCampaign = { code: campaignCode, completed: [] };
        } else if (action?.type === 'campaign' && action.operation === 'join') {
          const campaignCode =
            typeof action.code === 'string' ? action.code.trim().toUpperCase() : '';
          if (!/^[A-HJ-NP-Z2-9]{8}$/.test(campaignCode)) {
            throw new RuleError('Enter an eight-character campaign code.');
          }
          campaign = store.getCampaign(campaignCode);
        }
        const next = applyAction(room, seat, action, input?.revision, campaign);
        store.save(next, newCampaign);
        publish(next);
        return undefined;
      }),
    );
    socket.on('disconnect', () => unbind(socket));
  });

  let closeVite: (() => Promise<void>) | undefined;
  if (!production) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: { server: http } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    closeVite = () => vite.close();
  } else {
    const client = resolve('dist/client');
    app.use(express.static(client, { index: false, maxAge: '1h' }));
    app.get('/{*path}', (_req, res) => {
      res.set('Cache-Control', 'no-cache');
      res.sendFile(resolve(client, 'index.html'));
    });
  }

  const cleanup = setInterval(() => {
    store.prune();
    for (const [ip, entry] of attempts) {
      if (Date.now() - entry.since > 60_000) attempts.delete(ip);
    }
  }, 15 * 60_000);
  cleanup.unref();

  return {
    http,
    io,
    store,
    async close() {
      clearInterval(cleanup);
      await closeVite?.();
      await new Promise<void>((resolve) => io.close(() => resolve()));
      await logger.close();
      store.close();
    },
  };
}
