import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  Credentials,
  RoomView,
  GameAction,
  Reply,
} from '../shared/types';

const STORAGE_KEY = 'duet.seats.v1';

interface SavedSeats {
  recent?: string;
  seats: Record<string, Credentials>;
}

function readSeats(): SavedSeats {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{"seats":{}}') as SavedSeats;
    return saved && typeof saved.seats === 'object' && saved.seats ? saved : { seats: {} };
  } catch {
    return { seats: {} };
  }
}

function initialRoom() {
  const fromLink = new URLSearchParams(location.search).get('room')?.trim().toUpperCase();
  const saved = readSeats();
  const code = fromLink || saved.recent || '';
  const candidate = saved.seats[code];
  return {
    code,
    credentials:
      candidate && typeof candidate.token === 'string' && /^[a-f0-9]{64}$/.test(candidate.token)
        ? candidate
        : null,
  };
}

export function useRoom() {
  const [initial] = useState(initialRoom);
  const [socket] = useState<Socket<ServerToClientEvents, ClientToServerEvents>>(() =>
    io({
      autoConnect: false,
      reconnectionDelay: 500,
      reconnectionDelayMax: 4_000,
    }),
  );
  const credentials = useRef<Credentials | null>(initial.credentials);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [status, setStatus] = useState<'connecting' | 'restoring' | 'ready' | 'offline'>(
    'connecting',
  );
  const [error, setError] = useState('');
  const [storageWarning, setStorageWarning] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  const remember = useCallback((value: Credentials) => {
    credentials.current = value;
    try {
      const saved = readSeats();
      saved.seats[value.code] = value;
      saved.recent = value.code;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch {
      setStorageWarning(true);
    }
    history.replaceState(null, '', `/?room=${value.code}`);
  }, []);

  useEffect(() => {
    function onConnect() {
      setError('');
      const saved = credentials.current;
      if (!saved) {
        setStatus('ready');
        return;
      }
      setStatus('restoring');
      socket.timeout(10_000).emit('resume', saved, (timeout, reply) => {
        if (timeout) {
          setStatus('offline');
          setError('Reconnection timed out. Tap Reconnect to try again.');
        } else if (!reply.ok) {
          setStatus('ready');
          setError(reply.error);
          if (reply.code === 'SESSION_EXPIRED') {
            credentials.current = null;
            setRoom(null);
            try {
              const stored = readSeats();
              delete stored.seats[saved.code];
              if (stored.recent === saved.code) delete stored.recent;
              localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
            } catch {
              setStorageWarning(true);
            }
          }
        } else {
          setRoom(reply.data);
          setStatus('ready');
        }
      });
    }
    function onState(state: RoomView) {
      setRoom(state);
    }
    function onDisconnect() {
      setStatus('offline');
    }
    function onConnectionError() {
      setStatus('offline');
    }
    socket.on('connect', onConnect);
    socket.on('state', onState);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectionError);
    socket.connect();
    return () => {
      socket.off('connect', onConnect);
      socket.off('state', onState);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectionError);
      socket.disconnect();
    };
  }, [socket]);

  const enter = useCallback(
    (name: string, code?: string) =>
      new Promise<boolean>((resolve) => {
        if (inFlight.current || status !== 'ready') return resolve(false);
        inFlight.current = true;
        setBusy(true);
        setError('');
        const done = (
          timeout: Error | null,
          reply: Reply<{ credentials: Credentials; state: RoomView }>,
        ) => {
          inFlight.current = false;
          setBusy(false);
          if (timeout) {
            setError('No response from the room. Please try again.');
            resolve(false);
          } else if (!reply.ok) {
            setError(reply.error);
            resolve(false);
          } else {
            remember(reply.data.credentials);
            setRoom(reply.data.state);
            resolve(true);
          }
        };
        const saved = code ? readSeats().seats[code.trim().toUpperCase()] : undefined;
        if (saved && typeof saved.token === 'string' && /^[a-f0-9]{64}$/.test(saved.token)) {
          socket.timeout(10_000).emit('resume', saved, (timeout, reply) => {
            if (timeout) done(timeout, { ok: false, error: 'Reconnection timed out.' });
            else if (!reply.ok) done(null, reply);
            else done(null, { ok: true, data: { credentials: saved, state: reply.data } });
          });
        } else if (code) socket.timeout(10_000).emit('join', { name, code }, done);
        else socket.timeout(10_000).emit('create', { name }, done);
      }),
    [socket, status, remember],
  );

  const act = useCallback(
    (action: GameAction) =>
      new Promise<boolean>((resolve) => {
        if (!room || inFlight.current || status !== 'ready') return resolve(false);
        inFlight.current = true;
        setBusy(true);
        setError('');
        socket
          .timeout(10_000)
          .emit('action', { revision: room.revision, action }, (timeout, reply) => {
            inFlight.current = false;
            setBusy(false);
            if (timeout) {
              setError(
                'No confirmation received. Reconnect to check the board before trying again.',
              );
              setStatus('offline');
              resolve(false);
            } else if (!reply.ok) {
              setError(reply.error);
              resolve(false);
            } else resolve(true);
          });
      }),
    [room, status, socket],
  );

  function leave() {
    socket.disconnect();
    credentials.current = null;
    setRoom(null);
    setError('');
    try {
      const saved = readSeats();
      delete saved.recent;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch {
      setStorageWarning(true);
    }
    history.replaceState(null, '', '/');
    setStatus('connecting');
    socket.connect();
  }

  function reconnect() {
    setStatus('connecting');
    socket.disconnect().connect();
  }

  return {
    room,
    status,
    busy,
    error,
    clearError: () => setError(''),
    storageWarning,
    initialCode: initial.code,
    enter,
    act,
    leave,
    reconnect,
  };
}
