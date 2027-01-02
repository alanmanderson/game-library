import { randomInt } from 'node:crypto';
import {
  PRESETS,
  type Seat,
  type Role,
  type Phase,
  type Settings,
  type Clue,
  type HistoryEvent,
  type GameAction,
  type RoomView,
  type Campaign,
} from '../shared/types.js';
import { MISSIONS, missionById, missionSettings, unlockedMissions } from '../shared/missions.js';
import { WORDS } from './words.js';

interface Card {
  word: string;
  found: boolean;
  missedBy: Seat[];
}

export interface Room {
  code: string;
  updatedAt: number;
  players: [{ name: string; tokenHash: string }, { name: string; tokenHash: string } | null];
  settings: Settings;
  campaignCode?: string;
  phase: Phase;
  revision: number;
  round: number;
  giver: Seat;
  keys: [Role[], Role[]];
  cards: Card[];
  clue: Clue | null;
  guessesThisTurn: number;
  timers: RoomView['timers'];
  suddenDeath: boolean;
  passed: Seat[];
  history: HistoryEvent[];
  outcome: string | null;
  score: number | null;
  rematchVotes: Seat[];
}

export class RuleError extends Error {}

export const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);
export const finished = (room: Room) => room.phase === 'won' || room.phase === 'lost';
export const remaining = (room: Room, seat: Seat) =>
  room.keys[seat].filter((role, i) => role === 'agent' && !room.cards[i].found).length;

function requireRule(condition: unknown, message: string): asserts condition {
  if (!condition) throw new RuleError(message);
}

function shuffled<T>(values: T[]): T[] {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function generateKeys(): [Role[], Role[]] {
  const pairs: [Role, Role][] = [];
  const roles: Role[] = ['agent', 'bystander', 'assassin'];
  const counts = [
    [3, 5, 1],
    [5, 7, 1],
    [1, 1, 1],
  ];
  roles.forEach((a, row) =>
    roles.forEach((b, column) => {
      for (let i = 0; i < counts[row][column]; i++) pairs.push([a, b]);
    }),
  );
  const mixed = shuffled(pairs);
  return [mixed.map(([a]) => a), mixed.map(([, b]) => b)];
}

export function createRoom(code: string, name: string, tokenHash: string): Room {
  return {
    code,
    updatedAt: Date.now(),
    players: [{ name, tokenHash }, null],
    settings: { ...PRESETS.standard },
    phase: 'lobby',
    revision: 0,
    round: 1,
    giver: 0,
    keys: [[], []],
    cards: [],
    clue: null,
    guessesThisTurn: 0,
    timers: { safe: 0, bystander: 9, spentSafe: 0, spentBystander: 0 },
    suddenDeath: false,
    passed: [],
    history: [],
    outcome: null,
    score: null,
    rematchVotes: [],
  };
}

function record(room: Room, event: Omit<HistoryEvent, 'id'>) {
  room.history.push({ ...event, id: room.history.length + 1 });
}

function lose(room: Room, reason: string) {
  room.phase = 'lost';
  room.outcome = reason;
  record(room, { type: 'lost', text: reason });
}

function spendSafe(room: Room) {
  if (room.timers.safe > 0) room.timers.safe--;
  else if (room.timers.bystander > 0) room.timers.bystander--;
  else throw new RuleError('There are no turns remaining.');
  room.timers.spentSafe++;
}

function win(room: Room) {
  if (!room.suddenDeath) spendSafe(room);
  room.phase = 'won';
  room.outcome = 'All 15 agents are safe. Mission accomplished.';
  room.score =
    3 * (room.timers.safe + room.timers.bystander) +
    room.timers.spentSafe -
    (room.suddenDeath ? 1 : 0);
  record(room, { type: 'won', text: room.outcome });
}

function suddenDeath(room: Room) {
  room.phase = 'sudden-death';
  room.suddenDeath = true;
  room.clue = null;
  record(room, {
    type: 'sudden',
    text: 'Sudden death. No new clues. Either player may guess; any wrong guess ends the mission.',
  });
}

function chooseGiver(room: Room, preferred: Seat) {
  const canGive = (seat: Seat) => remaining(room, seat) > 0 && !room.passed.includes(seat);
  if (canGive(preferred)) room.giver = preferred;
  else if (canGive(other(preferred))) room.giver = other(preferred);
  else {
    suddenDeath(room);
    return;
  }
  room.phase = 'clue';
}

function nextTurn(room: Room) {
  room.clue = null;
  room.guessesThisTurn = 0;
  if (room.timers.safe + room.timers.bystander === 0) suddenDeath(room);
  else {
    room.round++;
    chooseGiver(room, other(room.giver));
  }
}

export function validateSettings(value: Settings): Settings {
  requireRule(value && typeof value === 'object', 'Choose a mission.');
  requireRule(
    ['standard', 'relaxed', 'challenge', 'custom', 'mission'].includes(value.difficulty),
    'Choose a valid mission.',
  );
  if (value.difficulty === 'mission') {
    const mission = missionById(value.missionId);
    requireRule(mission, 'Choose a city mission.');
    return missionSettings(mission);
  }
  if (value.difficulty !== 'custom') return { ...PRESETS[value.difficulty] };
  requireRule(
    Number.isInteger(value.turns) && value.turns >= 1 && value.turns <= 11,
    'Custom missions need 1 to 11 turns.',
  );
  requireRule(
    Number.isInteger(value.bystanders) && value.bystanders >= 0 && value.bystanders <= value.turns,
    'Bystander tokens must be between zero and the number of turns.',
  );
  return { difficulty: 'custom', turns: value.turns, bystanders: value.bystanders };
}

function start(room: Room, firstGiver: Seat) {
  room.keys = generateKeys();
  room.cards = shuffled(WORDS)
    .slice(0, 25)
    .map((word) => ({ word, found: false, missedBy: [] }));
  room.phase = 'clue';
  room.giver = firstGiver;
  room.round = 1;
  room.clue = null;
  room.guessesThisTurn = 0;
  room.timers = {
    safe: room.settings.turns - room.settings.bystanders,
    bystander: room.settings.bystanders,
    spentSafe: 0,
    spentBystander: 0,
  };
  room.suddenDeath = false;
  room.passed = [];
  room.history = [];
  room.outcome = null;
  room.score = null;
  room.rematchVotes = [];
  record(room, { type: 'start', text: 'Mission started. Find 15 agents together.' });
}

function checkCampaignMission(room: Room, campaign: Campaign | null) {
  if (!room.campaignCode) return;
  requireRule(campaign?.code === room.campaignCode, 'Resume your campaign before starting.');
  requireRule(
    room.settings.difficulty === 'mission' &&
      unlockedMissions(campaign.completed).has(room.settings.missionId ?? ''),
    'Choose an unlocked city, or switch to quick play.',
  );
}

export function applyAction(
  room: Room,
  seat: Seat,
  action: GameAction,
  revision: number,
  campaign: Campaign | null = null,
): Room {
  requireRule(room.revision === revision, 'The board changed. Review it and try again.');
  requireRule(room.players[seat], 'Your seat is not available.');
  requireRule(action && typeof action === 'object', 'That action was not recognized.');
  // Work on a copy so rejected actions never partially mutate a saved room.
  const next = structuredClone(room);
  switch (action.type) {
    case 'settings': {
      requireRule(next.phase === 'lobby', 'Mission settings can only change before starting.');
      requireRule(seat === 0, 'The room creator chooses the mission.');
      next.settings = validateSettings(action.settings);
      checkCampaignMission(next, campaign);
      break;
    }
    case 'campaign': {
      requireRule(next.phase === 'lobby', 'Campaigns can only change before starting.');
      requireRule(seat === 0, 'The room creator chooses the campaign.');
      requireRule(
        ['create', 'join', 'leave'].includes(action.operation),
        'Choose a campaign action.',
      );
      if (action.operation === 'leave') {
        delete next.campaignCode;
        next.settings = { ...PRESETS.standard };
      } else {
        requireRule(campaign, 'Campaign not found. Check your saved campaign code.');
        next.campaignCode = campaign.code;
        const unlocked = unlockedMissions(campaign.completed);
        const mission =
          MISSIONS.find((city) => unlocked.has(city.id) && !campaign.completed.includes(city.id)) ??
          MISSIONS[0];
        next.settings = missionSettings(mission);
      }
      break;
    }
    case 'start': {
      requireRule(next.phase === 'lobby', 'The mission has already started.');
      requireRule(seat === 0, 'The room creator starts the mission.');
      requireRule(next.players[1], 'Your partner needs to join first.');
      checkCampaignMission(next, campaign);
      requireRule(
        action.firstGiver === 0 || action.firstGiver === 1,
        'Choose who gives the first clue.',
      );
      start(next, action.firstGiver);
      break;
    }
    case 'clue': {
      requireRule(
        next.phase === 'clue' && next.giver === seat,
        'It is not your turn to give a clue.',
      );
      requireRule(typeof action.word === 'string', 'Enter a one-word clue.');
      const word = action.word.trim().normalize('NFC');
      requireRule(
        /^[\p{L}\p{N}][\p{L}\p{N}\p{M}'’-]{0,31}$/u.test(word),
        'Use one word (up to 32 letters). Hyphens and apostrophes are okay.',
      );
      requireRule(
        !next.cards.some(
          (card) =>
            !card.found &&
            card.missedBy.length < 2 &&
            card.word.toLocaleLowerCase('en') === word.toLocaleLowerCase('en'),
        ),
        'That word is still on the board. Choose a different clue.',
      );
      requireRule(
        Number.isInteger(action.count) && action.count >= 0 && action.count <= 9,
        'Choose a number from 0 to 9.',
      );
      next.clue = { word, count: action.count, giver: seat, turn: next.round };
      next.guessesThisTurn = 0;
      next.phase = 'guess';
      record(next, {
        type: 'clue',
        seat,
        word,
        count: action.count,
        text: `${next.players[seat]!.name} gave a clue: ${word} · ${action.count}`,
      });
      break;
    }
    case 'guess': {
      requireRule(
        next.phase === 'guess' || next.phase === 'sudden-death',
        'Wait for a clue before guessing.',
      );
      requireRule(
        next.phase === 'sudden-death' || next.giver !== seat,
        'Your partner is guessing this turn.',
      );
      requireRule(remaining(next, other(seat)) > 0, 'You have already found all your agents.');
      requireRule(
        Number.isInteger(action.index) && action.index >= 0 && action.index < 25,
        'Choose a word on the board.',
      );
      const card = next.cards[action.index];
      requireRule(
        !card.found && !card.missedBy.includes(seat),
        'You have already resolved that word.',
      );
      const role = next.keys[other(seat)][action.index];
      record(next, {
        type: role,
        seat,
        word: card.word,
        text: `${next.players[seat]!.name} guessed ${card.word}: ${role}.`,
      });
      next.guessesThisTurn++;
      if (role === 'assassin') {
        lose(next, `${card.word} was an assassin. Your next mission awaits.`);
      } else if (role === 'bystander') {
        card.missedBy.push(seat);
        if (next.suddenDeath) {
          lose(next, `${card.word} was a bystander. No mistakes are allowed in sudden death.`);
        } else if (next.timers.bystander > 0) {
          next.timers.bystander--;
          next.timers.spentBystander++;
          nextTurn(next);
        } else if (next.timers.safe >= 2) {
          next.timers.safe -= 2;
          next.timers.spentBystander += 2;
          nextTurn(next);
        } else {
          next.timers.spentBystander += next.timers.safe;
          next.timers.safe = 0;
          lose(next, 'That bystander cost two turns, but only one was left.');
        }
      } else {
        card.found = true;
        if (next.cards.filter((item) => item.found).length === 15) {
          win(next);
        } else if (!next.suddenDeath && remaining(next, next.giver) === 0) {
          record(next, {
            type: 'end',
            seat,
            text: 'All agents for this key are found. Turn complete.',
          });
          spendSafe(next);
          nextTurn(next);
        }
      }
      break;
    }
    case 'end': {
      requireRule(
        next.phase === 'guess' && seat !== next.giver,
        'Only the guesser can end this turn.',
      );
      requireRule(next.guessesThisTurn > 0, 'Make at least one guess before ending your turn.');
      spendSafe(next);
      record(next, { type: 'end', seat, text: `${next.players[seat]!.name} ended the turn.` });
      nextTurn(next);
      break;
    }
    case 'pass': {
      requireRule(
        next.phase === 'clue' && seat === next.giver,
        'You can pass only before your clue.',
      );
      next.passed.push(seat);
      record(next, {
        type: 'end',
        seat,
        text: `${next.players[seat]!.name} will give no more clues this mission.`,
      });
      chooseGiver(next, other(seat));
      break;
    }
    case 'rematch': {
      requireRule(finished(next), 'Finish this mission before starting another.');
      requireRule(!next.rematchVotes.includes(seat), 'Waiting for your partner to agree.');
      next.rematchVotes.push(seat);
      if (next.rematchVotes.length === 2) {
        next.phase = 'lobby';
        next.keys = [[], []];
        next.cards = [];
        next.history = [];
        next.clue = null;
        next.outcome = null;
        next.score = null;
        next.rematchVotes = [];
      }
      break;
    }
    default:
      throw new RuleError('That action was not recognized.');
  }
  next.revision++;
  next.updatedAt = Date.now();
  return next;
}

export function roomView(
  room: Room,
  seat: Seat,
  online: [boolean, boolean],
  campaign: Campaign | null = null,
): RoomView {
  const isFinished = finished(room);
  return {
    code: room.code,
    me: seat,
    players: [
      { name: room.players[0].name, online: online[0] },
      room.players[1] ? { name: room.players[1].name, online: online[1] } : null,
    ],
    settings: room.settings,
    campaign,
    phase: room.phase,
    revision: room.revision,
    round: room.round,
    giver: room.giver,
    cards: room.cards.map((card, i) => ({
      ...card,
      // The persisted log also provides attribution for rooms created before this field existed.
      foundBy: card.found
        ? (room.history.find((event) => event.type === 'agent' && event.word === card.word)?.seat ??
          null)
        : null,
      myRole: room.keys[seat][i],
      ...(isFinished ? { otherRole: room.keys[other(seat)][i] } : {}),
    })),
    clue: room.clue,
    guessesThisTurn: room.guessesThisTurn,
    agentsFound: room.cards.filter((card) => card.found).length,
    myAgentsRemaining: remaining(room, seat),
    partnerFinished: remaining(room, other(seat)) === 0,
    timers: room.timers,
    suddenDeath: room.suddenDeath,
    passed: room.passed,
    history: room.history,
    outcome: room.outcome,
    score: room.score,
    rematchVotes: room.rematchVotes,
  };
}
