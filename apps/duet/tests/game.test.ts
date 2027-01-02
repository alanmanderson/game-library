import { describe, expect, it } from 'vitest';
import {
  applyAction,
  createRoom,
  generateKeys,
  other,
  remaining,
  roomView,
  type Room,
} from '../server/game';
import { WORDS } from '../server/words';
import { PRESETS, type GameAction, type Role, type Seat } from '../shared/types';

function game(turns = 9, bystanders = turns) {
  const room = createRoom('ABC234', 'Fox', 'secret-zero');
  room.players[1] = { name: 'Owl', tokenHash: 'secret-one' };
  room.settings = { difficulty: 'custom', turns, bystanders };
  return applyAction(room, 0, { type: 'start', firstGiver: 0 }, 0);
}

const act = (room: Room, seat: Seat, action: GameAction) =>
  applyAction(room, seat, action, room.revision);
const clue = (room: Room, count = 1) =>
  act(room, room.giver, { type: 'clue', word: 'Together', count });
const find = (room: Room, key: Seat, role: Role, otherRole?: Role) =>
  room.keys[key].findIndex(
    (value, i) =>
      value === role &&
      !room.cards[i].found &&
      !room.cards[i].missedBy.includes(other(key)) &&
      (!otherRole || room.keys[other(key)][i] === otherRole),
  );

describe('two-sided key and private state', () => {
  it('creates the exact official pair distribution and 15 distinct agents', () => {
    for (let attempt = 0; attempt < 30; attempt++) {
      const keys = generateKeys();
      const pairs = new Map<string, number>();
      keys[0].forEach((value, i) => {
        const pair = `${value}/${keys[1][i]}`;
        pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
      });
      expect(Object.fromEntries(pairs)).toEqual({
        'agent/agent': 3,
        'agent/bystander': 5,
        'agent/assassin': 1,
        'bystander/agent': 5,
        'bystander/bystander': 7,
        'bystander/assassin': 1,
        'assassin/agent': 1,
        'assassin/bystander': 1,
        'assassin/assassin': 1,
      });
      expect(keys[0].filter((v, i) => v === 'agent' || keys[1][i] === 'agent')).toHaveLength(15);
    }
    const room = game();
    expect(new Set(WORDS).size).toBe(WORDS.length);
    expect(new Set(room.cards.map((c) => c.word)).size).toBe(25);
  });

  it('sends only your key, not your partner’s key, counts, or credentials', () => {
    const room = game();
    const view = roomView(room, 0, [true, false]);
    expect(view.cards.map((c) => c.myRole)).toEqual(room.keys[0]);
    expect(view.cards.every((c) => !('otherRole' in c))).toBe(true);
    expect(view).not.toHaveProperty('remainingFor');
    expect(view).not.toHaveProperty('keys');
    expect(JSON.stringify(view)).not.toContain('secret');
    expect(view.myAgentsRemaining).toBe(9);
  });

  it.each([0, 1] as const)(
    'identifies seat %i as the finder without losing either private role',
    (guesser) => {
      let room = game();
      room.giver = other(guesser);
      room = clue(room);
      for (const originalRole of ['agent', 'bystander', 'assassin'] as const) {
        const index = find(room, other(guesser), 'agent', originalRole);
        room = act(room, guesser, { type: 'guess', index });
        const mine = roomView(room, guesser, [true, true]).cards[index];
        const partner = roomView(room, other(guesser), [true, true]).cards[index];
        expect(mine).toMatchObject({ found: true, foundBy: guesser, myRole: originalRole });
        expect(partner).toMatchObject({ found: true, foundBy: guesser, myRole: 'agent' });
        expect(mine).not.toHaveProperty('otherRole');
        expect(partner).not.toHaveProperty('otherRole');
      }
    },
  );

  it('recovers the successful finder from saved history rather than an earlier bystander guess', () => {
    let room = clue(game());
    const index = find(room, 0, 'bystander', 'agent');
    room = act(room, 1, { type: 'guess', index });
    expect(roomView(room, 0, [true, true]).cards[index]).toMatchObject({
      found: false,
      foundBy: null,
      missedBy: [1],
    });
    room = act(clue(room), 0, { type: 'guess', index });
    const savedRoom = JSON.parse(JSON.stringify(room)) as Room;
    expect(roomView(savedRoom, 0, [true, true]).cards[index]).toMatchObject({
      found: true,
      foundBy: 0,
      missedBy: [1],
      myRole: 'bystander',
    });
    expect(roomView(savedRoom, 1, [true, true]).cards[index].foundBy).toBe(0);
  });
});

describe('clues, guesses, and role changes', () => {
  it('resolves against the partner’s key, even when your key says assassin', () => {
    let room = clue(game());
    const index = find(room, 0, 'agent', 'assassin');
    room = act(room, 1, { type: 'guess', index });
    expect(room.cards[index].found).toBe(true);
    expect(room.phase).toBe('guess');
  });

  it('allows unlimited guesses and requires a guess even for a zero clue', () => {
    let room = clue(game(), 0);
    expect(() => act(room, 1, { type: 'end' })).toThrow('at least one guess');
    for (let i = 0; i < 4; i++)
      room = act(room, 1, { type: 'guess', index: find(room, 0, 'agent') });
    expect(room.guessesThisTurn).toBe(4);
    expect(room.phase).toBe('guess');
    room = act(room, 1, { type: 'end' });
    expect(room.phase).toBe('clue');
    expect(room.giver).toBe(1);
    expect(room.timers.bystander).toBe(8);
    expect(room.timers.spentSafe).toBe(1);
  });

  it('marks bystanders per guesser and lets the other player find that agent', () => {
    let room = clue(game());
    const index = find(room, 0, 'bystander', 'agent');
    room = act(room, 1, { type: 'guess', index });
    expect(room.cards[index].missedBy).toEqual([1]);
    expect(room.timers.spentBystander).toBe(1);
    expect(room.giver).toBe(1);
    room = clue(room);
    room = act(room, 0, { type: 'guess', index });
    expect(room.cards[index].found).toBe(true);
    expect(room.cards[index].missedBy).toEqual([1]);
  });

  it('covers double bystanders and permits them as subsequent clues', () => {
    let room = clue(game());
    const index = find(room, 0, 'bystander', 'bystander');
    room = act(room, 1, { type: 'guess', index });
    expect(() => act(room, 1, { type: 'clue', word: room.cards[index].word, count: 1 })).toThrow(
      'still on the board',
    );
    room = clue(room);
    room = act(room, 0, { type: 'guess', index });
    expect(room.cards[index].missedBy).toEqual([1, 0]);
    room = act(room, 0, { type: 'clue', word: room.cards[index].word, count: 1 });
    expect(() => act(room, 1, { type: 'guess', index })).toThrow('already resolved');
  });

  it('automatically ends a completed key and skips future clues from it', () => {
    let room = game();
    const target = find(room, 0, 'agent', 'bystander');
    room.cards.forEach((c, i) => {
      c.found = room.keys[0][i] === 'agent' && i !== target;
    });
    room = act(clue(room), 1, { type: 'guess', index: target });
    expect(remaining(room, 0)).toBe(0);
    expect(room.giver).toBe(1);
    expect(room.phase).toBe('clue');
    room = act(clue(room), 0, { type: 'guess', index: find(room, 1, 'agent') });
    room = act(room, 0, { type: 'end' });
    expect(room.giver).toBe(1);
  });

  it('rejects wrong players, invalid words, fractional counts, and stale revisions without mutation', () => {
    const room = game();
    const before = structuredClone(room);
    expect(() => act(room, 1, { type: 'clue', word: 'Together', count: 1 })).toThrow(
      'not your turn',
    );
    expect(() => act(room, 0, { type: 'clue', word: 'two words', count: 2 })).toThrow('one word');
    expect(() =>
      act(room, 0, { type: 'clue', word: room.cards[0].word.toLowerCase(), count: 2 }),
    ).toThrow('still on the board');
    expect(() => act(room, 0, { type: 'clue', word: 'Together', count: 1.5 })).toThrow('0 to 9');
    expect(() => applyAction(room, 0, { type: 'pass' }, room.revision - 1)).toThrow(
      'board changed',
    );
    expect(room).toEqual(before);
    expect(() => act(clue(room), 0, { type: 'guess', index: 0 })).toThrow('partner is guessing');
    expect(() => act(clue(room), 1, { type: 'guess', index: -1 })).toThrow('Choose a word');
  });
});

describe('endings and mission clocks', () => {
  it('loses immediately on an assassin and reveals both keys only afterwards', () => {
    let room = clue(game());
    room = act(room, 1, { type: 'guess', index: find(room, 0, 'assassin') });
    expect(room.phase).toBe('lost');
    expect(roomView(room, 0, [true, true]).cards.map((c) => c.otherRole)).toEqual(room.keys[1]);
    expect(() => act(room, 1, { type: 'guess', index: 0 })).toThrow('Wait for a clue');
  });

  it('charges the winning turn, wins immediately on the last token, and scores it', () => {
    let room = game(1);
    const target = find(room, 0, 'agent', 'agent');
    room.cards.forEach((c, i) => {
      c.found = i !== target && room.keys.some((key) => key[i] === 'agent');
    });
    room = act(clue(room), 1, { type: 'guess', index: target });
    expect(room.phase).toBe('won');
    expect(room.suddenDeath).toBe(false);
    expect(room.timers.bystander).toBe(0);
    expect(room.score).toBe(1);
  });

  it('starts sudden death after the last turn and allows either seat to guess', () => {
    let room = clue(game(1));
    room = act(room, 1, { type: 'guess', index: find(room, 0, 'agent') });
    room = act(room, 1, { type: 'end' });
    expect(room.phase).toBe('sudden-death');
    expect(() => clue(room)).toThrow('not your turn');
    room = act(room, 0, { type: 'guess', index: find(room, 1, 'agent') });
    room = act(room, 1, { type: 'guess', index: find(room, 0, 'agent') });
    expect(room.phase).toBe('sudden-death');
    room = act(room, 0, { type: 'guess', index: find(room, 1, 'bystander') });
    expect(room.phase).toBe('lost');
  });

  it('can win in sudden death without charging an extra timer', () => {
    let room = clue(game(1));
    room = act(room, 1, { type: 'guess', index: find(room, 0, 'bystander') });
    expect(room.phase).toBe('sudden-death');
    while (room.phase !== 'won') {
      const key: Seat = remaining(room, 0) ? 0 : 1;
      room = act(room, other(key), { type: 'guess', index: find(room, key, 'agent') });
    }
    expect(room.score).toBe(-1);
    expect(room.timers.spentSafe).toBe(0);
  });

  it.each([1, 2, 3])(
    'charges two safe tokens for a bystander with %i safe tokens left',
    (turns) => {
      let room = clue(game(turns, 0));
      room = act(room, 1, { type: 'guess', index: find(room, 0, 'bystander') });
      expect(room.phase).toBe(turns === 1 ? 'lost' : turns === 2 ? 'sudden-death' : 'clue');
      expect(room.timers.safe).toBe(Math.max(0, turns - 2));
    },
  );

  it('uses safe tokens first for a voluntary stop, and bystander tokens for mistakes', () => {
    let room = clue(game(5, 2));
    room = act(room, 1, { type: 'guess', index: find(room, 0, 'agent') });
    room = act(room, 1, { type: 'end' });
    expect(room.timers).toMatchObject({ safe: 2, bystander: 2, spentSafe: 1 });
    room = act(clue(room), 0, { type: 'guess', index: find(room, 1, 'bystander') });
    expect(room.timers).toMatchObject({ safe: 2, bystander: 1, spentBystander: 1 });
  });

  it('supports permanent passing without spending tokens and needs both rematch votes', () => {
    let room = act(game(), 0, { type: 'pass' });
    expect(room.giver).toBe(1);
    expect(room.timers.bystander).toBe(9);
    room = act(room, 1, { type: 'pass' });
    expect(room.phase).toBe('sudden-death');
    room = act(room, 0, { type: 'guess', index: find(room, 1, 'assassin') });
    room = act(room, 0, { type: 'rematch' });
    expect(room.phase).toBe('lost');
    expect(() => act(room, 0, { type: 'rematch' })).toThrow('Waiting for your partner');
    room = act(room, 1, { type: 'rematch' });
    expect(room.phase).toBe('lobby');
    expect(room.cards).toEqual([]);
    expect(room.keys).toEqual([[], []]);
    room = act(room, 0, { type: 'settings', settings: PRESETS.relaxed });
    room = act(room, 0, { type: 'start', firstGiver: 1 });
    expect(room.giver).toBe(1);
    expect(room.timers.bystander).toBe(11);
    expect(room.passed).toEqual([]);
  });
});
