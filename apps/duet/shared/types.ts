export type Seat = 0 | 1;
export type Role = 'agent' | 'bystander' | 'assassin';
export type Phase = 'lobby' | 'clue' | 'guess' | 'sudden-death' | 'won' | 'lost';
export type Difficulty = 'standard' | 'relaxed' | 'challenge' | 'custom' | 'mission';

export interface Settings {
  difficulty: Difficulty;
  turns: number;
  bystanders: number;
  missionId?: string;
}

export const PRESETS: Record<Exclude<Difficulty, 'custom' | 'mission'>, Settings> = {
  standard: { difficulty: 'standard', turns: 9, bystanders: 9 },
  relaxed: { difficulty: 'relaxed', turns: 11, bystanders: 11 },
  challenge: { difficulty: 'challenge', turns: 8, bystanders: 3 },
};

export interface Campaign {
  code: string;
  completed: string[];
}

export interface Clue {
  word: string;
  count: number;
  giver: Seat;
  turn: number;
}

export interface HistoryEvent {
  id: number;
  type: 'start' | 'clue' | 'agent' | 'bystander' | 'assassin' | 'end' | 'sudden' | 'won' | 'lost';
  text: string;
  seat?: Seat;
  word?: string;
  count?: number;
}

export interface CardView {
  word: string;
  found: boolean;
  foundBy: Seat | null;
  missedBy: Seat[];
  myRole: Role;
  otherRole?: Role;
}

export interface PlayerView {
  name: string;
  online: boolean;
}

export interface RoomView {
  code: string;
  me: Seat;
  players: [PlayerView | null, PlayerView | null];
  settings: Settings;
  campaign: Campaign | null;
  phase: Phase;
  revision: number;
  round: number;
  giver: Seat;
  cards: CardView[];
  clue: Clue | null;
  guessesThisTurn: number;
  agentsFound: number;
  myAgentsRemaining: number;
  partnerFinished: boolean;
  timers: { safe: number; bystander: number; spentSafe: number; spentBystander: number };
  suddenDeath: boolean;
  passed: Seat[];
  history: HistoryEvent[];
  outcome: string | null;
  score: number | null;
  rematchVotes: Seat[];
}

export type GameAction =
  | { type: 'settings'; settings: Settings }
  | { type: 'campaign'; operation: 'create' | 'join' | 'leave'; code?: string }
  | { type: 'start'; firstGiver: Seat }
  | { type: 'clue'; word: string; count: number }
  | { type: 'guess'; index: number }
  | { type: 'end' }
  | { type: 'pass' }
  | { type: 'rematch' };

export interface Credentials {
  code: string;
  token: string;
}

export type Reply<T = undefined> =
  { ok: true; data: T } | { ok: false; error: string; code?: 'SESSION_EXPIRED' };

export interface ServerToClientEvents {
  state: (state: RoomView) => void;
}

export interface ClientToServerEvents {
  create: (
    input: { name: string },
    callback: (reply: Reply<{ credentials: Credentials; state: RoomView }>) => void,
  ) => void;
  join: (
    input: { name: string; code: string },
    callback: (reply: Reply<{ credentials: Credentials; state: RoomView }>) => void,
  ) => void;
  resume: (input: Credentials, callback: (reply: Reply<RoomView>) => void) => void;
  action: (
    input: { revision: number; action: GameAction },
    callback: (reply: Reply) => void,
  ) => void;
}
