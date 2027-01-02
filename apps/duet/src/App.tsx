import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCheck,
  ChevronDown,
  CircleHelp,
  Copy,
  DoorOpen,
  Eye,
  Fingerprint,
  Flag,
  History,
  KeyRound,
  Link,
  LoaderCircle,
  LockKeyhole,
  Radio,
  Send,
  ShieldCheck,
  Skull,
  Sparkles,
  Timer,
  UserRound,
  UsersRound,
  WifiOff,
  X,
} from 'lucide-react';
import { PRESETS, type RoomView, type GameAction, type Seat, type Settings } from '../shared/types';
import { useRoom } from './useRoom';
import { Modal } from './Modal';
import { Rules } from './Rules';
import { CampaignSetup, CityMissions } from './Missions';
import { MISSIONS, missionById, missionSettings } from '../shared/missions';

type Act = (action: GameAction) => Promise<boolean>;
const partnerOf = (seat: Seat): Seat => (seat === 0 ? 1 : 0);
const missionNames = {
  standard: 'Standard',
  relaxed: 'Relaxed',
  challenge: 'Challenge',
  custom: 'Custom',
  mission: 'City mission',
};

function Brand({ small = false }: { small?: boolean }) {
  return (
    <div className={`brand ${small ? 'small' : ''}`}>
      <div className="brand-icon">
        <Fingerprint size={small ? 25 : 30} strokeWidth={1.5} />
      </div>
      <div>
        <span className="brand-name">
          duet<span className="brand-dot">.</span>
        </span>
        <span className="brand-caption">A WORD MISSION FOR TWO</span>
      </div>
    </div>
  );
}

function Landing({
  initialCode,
  enter,
  disabled,
  busy,
  onRules,
}: {
  initialCode: string;
  enter: (name: string, code?: string) => Promise<boolean>;
  disabled: boolean;
  busy: boolean;
  onRules: () => void;
}) {
  const [joining, setJoining] = useState(!!initialCode);
  const [name, setName] = useState('');
  const [code, setCode] = useState(initialCode);

  function submit(event: FormEvent) {
    event.preventDefault();
    void enter(name, joining ? code : undefined);
  }

  return (
    <main className="landing">
      <header className="landing-header">
        <Brand />
        <button className="subtle-button" onClick={onRules} aria-label="How to play">
          <CircleHelp size={18} />
          <span>How to play</span>
        </button>
      </header>
      <div className="landing-content">
        <section className="hero">
          <div className="eyebrow">
            <span className="live-dot" /> TWO PLAYERS. SAME SIDE.
          </div>
          <h1>
            Great minds.
            <br />
            <em>Secret signals.</em>
          </h1>
          <p className="hero-description">
            Find the words. Dodge the assassins.
            <br className="desktop-break" />A little intuition goes a long way.
          </p>
          <div className="hero-art" aria-hidden="true">
            <div className="dossier-back">
              <span>FIELD NOTES / 015</span>
              <div className="dossier-lines" />
            </div>
            <div className="sample-card card-moon">
              <span>07 / AGENT</span>
              <Fingerprint size={35} strokeWidth={1.3} />
              <strong>MOON</strong>
            </div>
            <div className="sample-card card-satellite">
              <span>12 / AGENT</span>
              <Fingerprint size={35} strokeWidth={1.3} />
              <strong>SATELLITE</strong>
            </div>
            <div className="sample-clue">
              <Radio size={17} />
              <span>Orbit</span>
              <b>2</b>
            </div>
            <div className="art-stamp">
              TOP
              <br />
              SECRET
            </div>
          </div>
          <div className="hero-facts">
            <span>
              <UsersRound size={17} /> Just the two of you
            </span>
            <span>
              <Timer size={17} /> 15–30 minutes
            </span>
            <span>
              <ShieldCheck size={17} /> No account needed
            </span>
          </div>
        </section>
        <section className="entry-card">
          <div className="entry-icon">
            <KeyRound size={25} strokeWidth={1.5} />
          </div>
          <h2>Your mission starts here.</h2>
          <p>One phone each. A shared room. You’re in.</p>
          <div className="segmented" aria-label="Room options">
            <button
              type="button"
              className={!joining ? 'active' : ''}
              onClick={() => setJoining(false)}
              aria-pressed={!joining}
            >
              Create a room
            </button>
            <button
              type="button"
              className={joining ? 'active' : ''}
              onClick={() => setJoining(true)}
              aria-pressed={joining}
            >
              Join a room
            </button>
          </div>
          <form onSubmit={submit} className="entry-form">
            <label htmlFor="callsign">
              Your name <span>or secret-agent alias</span>
            </label>
            <input
              id="callsign"
              autoComplete="nickname"
              placeholder="e.g. Agent Fox"
              maxLength={24}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            {joining && (
              <>
                <label htmlFor="room-code">Room code</label>
                <input
                  id="room-code"
                  className="code-input"
                  placeholder="ABC234"
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  minLength={6}
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  required
                />
              </>
            )}
            <button
              className="primary-button"
              disabled={disabled || busy || !name.trim() || (joining && code.length !== 6)}
            >
              {busy ? <LoaderCircle className="spin" size={18} /> : null}
              {joining ? 'Join your partner' : 'Create a private room'}
              {!busy && <ArrowRight size={18} />}
            </button>
          </form>
          <div className="entry-note">
            <LockKeyhole size={15} />
            <span>Only two seats. Only your secret key.</span>
          </div>
        </section>
      </div>
      <footer className="landing-footer">
        <span>LESS SMALL TALK. MORE SECRET SIGNALS.</span>
        <span>A family edition inspired by Codenames Duet.</span>
      </footer>
    </main>
  );
}

function Invite({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState(false);
  const link = `${location.origin}/?room=${code}`;
  const timeout = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timeout.current), []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      timeout.current = setTimeout(() => setCopied(false), 2_500);
    } catch {
      setFallback(true);
    }
  }
  return (
    <div className="invite">
      <div>
        <span className="eyebrow">YOUR PRIVATE ROOM</span>
        <strong className="room-code">{code}</strong>
      </div>
      <button className="secondary-button" onClick={() => void copy()}>
        {copied ? <Check size={17} /> : <Copy size={17} />}
        {copied ? 'Copied!' : 'Copy invite'}
      </button>
      <p>Send this code or invite link to your partner. They can join on their own phone.</p>
      {fallback && (
        <label className="copy-fallback">
          Copy this link
          <input
            aria-label="Invite link"
            value={link}
            readOnly
            onFocus={(e) => e.target.select()}
          />
        </label>
      )}
      <span className="sr-only" role="status">
        {copied ? 'Invite link copied' : ''}
      </span>
    </div>
  );
}

function Lobby({ room, act, disabled }: { room: RoomView; act: Act; disabled: boolean }) {
  const [firstGiver, setFirstGiver] = useState<Seat>(0);
  const creator = room.me === 0;
  const ready = !!room.players[1];
  const settings = room.settings;

  function update(settings: Settings) {
    void act({ type: 'settings', settings });
  }
  return (
    <main className="lobby">
      <section className="lobby-intro">
        <span className="eyebrow">
          <Radio size={15} /> MISSION BRIEFING
        </span>
        <h1>{ready ? 'Your team is ready.' : 'Every agent needs a partner.'}</h1>
        <p>
          {ready
            ? 'Pick a mission, keep your screens to yourselves, and trust your partner.'
            : 'Invite your other half. No accounts, no setup. Just a code and a little teamwork.'}
        </p>
      </section>
      <div className="lobby-columns">
        <section className="panel team-panel">
          <Invite code={room.code} />
          <div className="team-list">
            {([0, 1] as const).map((seat) => (
              <div className="team-member" key={seat}>
                <div className={`avatar ${!room.players[seat] ? 'empty' : ''}`}>
                  <UserRound size={22} />
                </div>
                <div>
                  <strong>{room.players[seat]?.name ?? 'Waiting for your partner…'}</strong>
                  <span>
                    {room.players[seat]
                      ? seat === room.me
                        ? 'You · private key ready at start'
                        : room.players[seat]?.online
                          ? 'Connected · ready to play'
                          : 'Offline · waiting to reconnect'
                      : 'Share the room code to fill this seat'}
                  </span>
                </div>
                {room.players[seat] && (
                  <span className={`status-dot ${room.players[seat]?.online ? 'online' : ''}`} />
                )}
              </div>
            ))}
          </div>
          <div className="briefing-note">
            <Eye size={22} />
            <p>
              <strong>Same words. Different secrets.</strong>Your key shows the agents your partner
              must find. Never show them your screen.
            </p>
          </div>
        </section>
        <section className="panel mission-panel">
          <div className="section-heading">
            <h2>Choose your mission</h2>
            <Flag size={20} />
          </div>
          {!creator && <p className="muted">Your partner is choosing the mission.</p>}
          <CampaignSetup
            key={room.campaign?.code ?? 'quick'}
            room={room}
            act={act}
            disabled={disabled}
          />
          {!room.campaign && (
            <div className="mission-options">
              {(['relaxed', 'standard', 'challenge', 'mission', 'custom'] as const).map(
                (difficulty) => {
                  const preset =
                    difficulty === 'custom'
                      ? { ...settings, difficulty }
                      : difficulty === 'mission'
                        ? missionSettings(MISSIONS[0])
                        : PRESETS[difficulty];
                  const description = {
                    relaxed: 'A little room to warm up',
                    standard: 'The classic Duet mission',
                    challenge: 'Fewer turns. Sharper clues.',
                    custom: 'Set your own turn budget',
                    mission: 'Choose an official city budget',
                  }[difficulty];
                  return (
                    <button
                      key={difficulty}
                      className={`mission-option ${settings.difficulty === difficulty ? 'selected' : ''}`}
                      disabled={!creator || disabled}
                      aria-pressed={settings.difficulty === difficulty}
                      onClick={() => update(preset)}
                    >
                      <span className="radio-ring">
                        {settings.difficulty === difficulty && <span />}
                      </span>
                      <span>
                        <strong>{missionNames[difficulty]}</strong>
                        <small>{description}</small>
                      </span>
                      <span className="mission-turns">
                        {difficulty === 'custom'
                          ? 'YOU PICK'
                          : difficulty === 'mission'
                            ? 'CITIES'
                            : `${PRESETS[difficulty].turns} TURNS`}
                      </span>
                    </button>
                  );
                },
              )}
            </div>
          )}
          {settings.difficulty === 'mission' && (
            <CityMissions room={room} act={act} disabled={disabled} />
          )}
          {settings.difficulty === 'custom' && (
            <div className="custom-settings">
              <label>
                Turns
                <select
                  value={settings.turns}
                  disabled={!creator || disabled}
                  onChange={(e) =>
                    update({
                      ...settings,
                      turns: +e.target.value,
                      bystanders: Math.min(settings.bystanders, +e.target.value),
                    })
                  }
                >
                  {Array.from({ length: 11 }, (_, i) => i + 1).map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <label>
                Bystander tokens
                <select
                  value={settings.bystanders}
                  disabled={!creator || disabled}
                  onChange={(e) => update({ ...settings, bystanders: +e.target.value })}
                >
                  {Array.from({ length: settings.turns + 1 }, (_, i) => i).map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {settings.bystanders < settings.turns && (
            <p className="mission-explanation">
              {settings.bystanders} bystander tokens. After those run out, a bystander costs two
              turns.
            </p>
          )}
          {creator && (
            <label className="first-giver">
              First clue
              <select value={firstGiver} onChange={(e) => setFirstGiver(+e.target.value as Seat)}>
                <option value={0}>I’ll give it</option>
                <option value={1}>{room.players[1]?.name ?? 'My partner'} will give it</option>
              </select>
            </label>
          )}
          <button
            className="primary-button"
            disabled={!creator || !ready || disabled || !room.players[1]?.online}
            onClick={() => void act({ type: 'start', firstGiver })}
          >
            {creator
              ? ready
                ? 'Start the mission'
                : 'Waiting for partner'
              : 'Waiting for room creator'}
            {ready ? <ArrowRight size={18} /> : <Radio size={18} />}
          </button>
          <p className="center fine-print">15 agents to find. You win or lose together.</p>
        </section>
      </div>
    </main>
  );
}

function Game({
  room,
  act,
  disabled,
  error,
  clearError,
}: {
  room: RoomView;
  act: Act;
  disabled: boolean;
  error: string;
  clearError: () => void;
}) {
  const partner = room.players[partnerOf(room.me)]!;
  const isGiver = room.giver === room.me;
  const ended = room.phase === 'won' || room.phase === 'lost';
  const [keyView, setKeyView] = useState(isGiver && !ended);
  const [otherKey, setOtherKey] = useState(false);
  const [selected, setSelected] = useState<{ index: number; revision: number } | null>(null);
  const [clueWord, setClueWord] = useState('');
  const [clueCount, setClueCount] = useState(2);
  const [passing, setPassing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [largeWords, setLargeWords] = useState(false);
  const lastPhase = useRef(`${room.phase}:${isGiver}`);
  const canGuess =
    !disabled &&
    !keyView &&
    !room.partnerFinished &&
    (room.phase === 'sudden-death' || (room.phase === 'guess' && !isGiver));
  const tokens = room.timers.safe + room.timers.bystander;
  const missionTitle =
    missionById(room.settings.missionId)?.name ?? missionNames[room.settings.difficulty];
  const selection = selected?.revision === room.revision ? selected : null;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    if (`${room.phase}:${isGiver}` !== lastPhase.current) {
      setSelected(null);
      if (room.phase === 'clue') {
        setKeyView(isGiver);
        setClueWord('');
      } else if (room.phase === 'guess') setKeyView(isGiver);
      else if (room.phase === 'sudden-death') setKeyView(false);
      lastPhase.current = `${room.phase}:${isGiver}`;
    }
  }, [room.phase, isGiver]);

  async function sendClue(event: FormEvent) {
    event.preventDefault();
    if (await act({ type: 'clue', word: clueWord, count: clueCount })) setClueWord('');
  }

  const title = ended
    ? room.phase === 'won'
      ? 'Mission accomplished.'
      : 'A mission worth another try.'
    : room.phase === 'sudden-death'
      ? 'One last chance. Make it count.'
      : room.phase === 'clue'
        ? isGiver
          ? 'Your turn to send a signal.'
          : `${partner.name} is finding a clue.`
        : isGiver
          ? `${partner.name} is making contact.`
          : 'Your turn to make contact.';
  const subtitle = ended
    ? room.outcome
    : room.phase === 'sudden-death'
      ? `No new clues. ${room.partnerFinished ? `${partner.name} makes the remaining guesses.` : room.myAgentsRemaining === 0 ? 'You make the remaining guesses.' : 'Either player can guess.'} Any wrong guess ends the mission.`
      : room.phase === 'clue'
        ? isGiver
          ? 'Connect the green words on your key with one clever clue.'
          : 'Keep your field board ready. Your partner’s clue will appear here.'
        : isGiver
          ? 'Let your clue do the talking. No extra hints!'
          : 'Find an agent, then keep going or end your turn.';

  return (
    <main className="game-layout">
      <div className="game-main">
        <section className="mission-status compact-status" aria-label="Mission progress">
          <div>
            <Fingerprint size={21} />
            <span>
              <strong>
                {room.agentsFound}
                <small> / 15</small>
              </strong>
              <span>AGENTS FOUND</span>
            </span>
          </div>
          <div>
            <Timer size={21} />
            <span>
              <strong>
                {tokens}
                <small> {tokens === 1 ? 'turn' : 'turns'}</small>
              </strong>
              <span>{room.suddenDeath ? 'SUDDEN DEATH' : 'REMAINING'}</span>
            </span>
          </div>
          <div className="bystander-budget">
            <UserRound size={18} />
            <span>
              <strong>{room.timers.bystander}</strong>
              <span>BYSTANDER TOKENS</span>
            </span>
          </div>
        </section>
        <section
          className={`turn-banner ${ended ? '' : 'compact-turn'} ${room.phase === 'sudden-death' || room.phase === 'lost' ? 'danger' : ''} ${room.phase === 'won' ? 'victory' : ''}`}
        >
          <div className="turn-symbol">
            {ended ? (
              room.phase === 'won' ? (
                <Sparkles />
              ) : (
                <Flag />
              )
            ) : room.phase === 'sudden-death' ? (
              <Skull />
            ) : isGiver ? (
              <Radio />
            ) : (
              <Fingerprint />
            )}
          </div>
          <div>
            <span className="eyebrow">
              {ended
                ? 'MISSION DEBRIEF'
                : room.phase === 'sudden-death'
                  ? 'SUDDEN DEATH'
                  : `${missionTitle} · TURN ${room.round} · ${isGiver ? 'YOU GIVE THE CLUE' : 'YOU GUESS'}`}
            </span>
            {room.phase === 'guess' && room.clue ? (
              <div className="current-clue inline-clue" aria-label="Current clue">
                <strong>{room.clue.word}</strong>
                <span className="clue-count">{room.clue.count}</span>
              </div>
            ) : (
              <h1>
                {ended
                  ? title
                  : room.phase === 'sudden-death'
                    ? 'No new clues. Any mistake ends the mission.'
                    : isGiver
                      ? 'Find a connection. Give a clue.'
                      : `${partner.name} is finding a clue.`}
              </h1>
            )}
            {ended && <p>{subtitle}</p>}
          </div>
        </section>
        {!ended && !room.suddenDeath && room.timers.bystander === 0 && (
          <p className="budget-warning" role="status">
            {tokens === 1
              ? 'No bystander tokens: one more mistake ends the mission.'
              : 'No bystander tokens: a bystander now costs 2 time tokens.'}
          </p>
        )}
        {!ended && !partner.online && (
          <div className="notice">
            <WifiOff size={17} />
            <span>{partner.name} is offline. Their seat and progress are saved.</span>
          </div>
        )}
        {!ended && room.partnerFinished && (
          <div className="notice">
            <CheckCheck size={17} />
            <span>
              You’ve found every agent on your partner’s key.{' '}
              {room.suddenDeath
                ? 'No more clues; your partner makes the remaining guesses.'
                : 'Keep giving clues for yours.'}
            </span>
          </div>
        )}
        {!ended && room.myAgentsRemaining === 0 && (
          <div className="notice">
            <CheckCheck size={17} />
            <span>
              Your partner has found all agents on your key.{' '}
              {room.suddenDeath
                ? 'Use earlier clues to make the remaining guesses.'
                : 'You’ll do the remaining guessing.'}
            </span>
          </div>
        )}
        {ended && (
          <div className="result-card">
            {room.phase === 'won' && (
              <div className="score">
                <strong>{room.score}</strong>
                <span>MISSION SCORE</span>
              </div>
            )}
            <div>
              <strong>{room.agentsFound} agents found together.</strong>
              <p>Both keys are now available to explore. Ready for a fresh set of words?</p>
              {room.phase === 'won' && room.campaign && (
                <p className="campaign-result">
                  {missionTitle} completed. Campaign progress saved; choose your next city together.
                </p>
              )}
            </div>
            <button
              className="primary-button"
              disabled={disabled || room.rematchVotes.includes(room.me)}
              onClick={() => void act({ type: 'rematch' })}
            >
              {room.rematchVotes.includes(room.me)
                ? 'Waiting for partner…'
                : room.rematchVotes.length
                  ? 'Accept next mission'
                  : 'Play again'}
              <ArrowRight size={17} />
            </button>
          </div>
        )}
        <section className="board-section" aria-label="Word board">
          <div className="board-toolbar">
            <div className="segmented board-tabs">
              <button
                aria-label="Field board"
                className={!keyView ? 'active' : ''}
                onClick={() => {
                  setKeyView(false);
                  setSelected(null);
                }}
                aria-pressed={!keyView}
              >
                <span>Board</span>
              </button>
              <button
                aria-label={ended ? 'Reveal keys' : 'My secret key'}
                className={keyView ? 'active' : ''}
                onClick={() => {
                  setKeyView(true);
                  setSelected(null);
                }}
                aria-pressed={keyView}
              >
                <LockKeyhole size={14} />
                <span>{ended ? 'Reveal keys' : 'My key'}</span>
              </button>
            </div>
            <button
              className="icon-button"
              aria-label="Previous clues"
              onClick={() => setShowHistory(true)}
            >
              <History size={19} />
            </button>
            <button
              className="word-size-button"
              aria-label="Larger words"
              aria-pressed={largeWords}
              onClick={() => setLargeWords(!largeWords)}
              title="Larger words"
            >
              Aa
            </button>
          </div>
          {keyView && (
            <div className="key-summary">
              {ended ? (
                <label>
                  Showing
                  <select
                    aria-label="Revealed key"
                    value={otherKey ? 'other' : 'mine'}
                    onChange={(e) => setOtherKey(e.target.value === 'other')}
                  >
                    <option value="mine">My key</option>
                    <option value="other">{partner.name}’s key</option>
                  </select>
                </label>
              ) : (
                <p>
                  <LockKeyhole size={14} />
                  <strong>Private key</strong> · {room.myAgentsRemaining} left for your partner.
                  {!isGiver && <span>Not the key for your guesses.</span>}
                </p>
              )}
            </div>
          )}
          <div className={`word-grid ${largeWords ? 'large-words' : ''}`}>
            {room.cards.map((card, index) => {
              const role = ended && otherKey ? card.otherRole! : card.myRole;
              const blockedForMe = card.missedBy.includes(room.me);
              const closed = card.missedBy.length === 2;
              const picked = selection?.index === index;
              const available = canGuess && !card.found && !blockedForMe;
              const keyRole = keyView ? role : '';
              const finder =
                card.foundBy === room.me
                  ? 'you'
                  : card.foundBy === partnerOf(room.me)
                    ? 'partner'
                    : null;
              const cardLabel = `${card.word}${card.found ? `, agent found${finder ? ` by ${finder}` : ''}` : closed ? ', bystander for both' : blockedForMe ? ', your earlier bystander' : ''}${keyRole ? `, ${role} on ${otherKey && ended ? 'partner' : 'your'} key` : ''}`;
              return (
                <button
                  key={card.word}
                  className={`word-card ${card.found ? 'resolved' : ''} ${closed && !keyView ? 'closed' : ''} ${keyRole ? `key-${keyRole}` : ''} ${picked ? 'picked' : ''} ${blockedForMe && !card.found && !keyView ? 'missed' : ''}`}
                  aria-label={cardLabel}
                  aria-disabled={!available}
                  aria-pressed={picked}
                  data-word={card.word}
                  data-index={index}
                  onClick={() => {
                    if (available) setSelected({ index, revision: room.revision });
                  }}
                >
                  <span className="card-top">
                    <span>{String(index + 1).padStart(2, '0')}</span>
                    {keyRole === 'agent' ? (
                      <Fingerprint size={14} />
                    ) : keyRole === 'assassin' ? (
                      <Skull size={14} />
                    ) : keyRole === 'bystander' ? (
                      <UserRound size={14} />
                    ) : card.found ? (
                      <CheckCheck size={14} />
                    ) : closed ? (
                      <X size={14} />
                    ) : (
                      <span className="card-tick" />
                    )}
                  </span>
                  <strong className={card.word.length > 8 ? 'long-word' : ''}>{card.word}</strong>
                  <span className="card-bottom">
                    {card.found ? (
                      <span className="found-label">
                        <CheckCheck size={8} aria-hidden="true" />
                        {finder ? finder.toUpperCase() : 'FOUND'}
                      </span>
                    ) : card.missedBy.length ? (
                      <span className="miss-mark">
                        {blockedForMe ? 'YOU' : 'PARTNER'}
                        {closed ? ' + PARTNER' : ''} <UserRound size={10} />
                      </span>
                    ) : (
                      <span className="card-line" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
        {!ended && (
          <section className="action-panel" aria-label="Turn actions">
            {error && (
              <div className="inline-error" role="alert">
                <span>{error}</span>
                <button className="icon-button" onClick={clearError} aria-label="Dismiss error">
                  <X size={18} />
                </button>
              </div>
            )}
            {room.phase === 'clue' && isGiver ? (
              <>
                <form className="clue-form" onSubmit={(event) => void sendClue(event)}>
                  <label className="clue-word">
                    <span className="sr-only">Clue word</span>
                    <input
                      aria-label="Clue word"
                      placeholder="Find a connection…"
                      value={clueWord}
                      onChange={(e) => setClueWord(e.target.value)}
                      maxLength={32}
                      autoComplete="off"
                      autoCapitalize="none"
                      required
                      disabled={disabled}
                    />
                  </label>
                  <label className="clue-number">
                    <span className="sr-only">Clue number</span>
                    <select
                      aria-label="Clue number"
                      value={clueCount}
                      onChange={(e) => setClueCount(+e.target.value)}
                      disabled={disabled}
                    >
                      {Array.from({ length: 10 }, (_, i) => (
                        <option key={i}>{i}</option>
                      ))}
                    </select>
                    <ChevronDown size={13} />
                  </label>
                  <button
                    className="primary-button send-button"
                    aria-label="Send clue"
                    disabled={disabled || !clueWord.trim()}
                  >
                    <Send size={17} />
                    <span>Send clue</span>
                  </button>
                </form>
              </>
            ) : room.phase === 'guess' && room.clue ? (
              <>
                {!isGiver && (
                  <div className="guess-actions">
                    <p>
                      {room.guessesThisTurn
                        ? 'Keep guessing, or save the rest for later.'
                        : 'Make at least one guess. There is no guess limit.'}
                    </p>
                    <button
                      className="secondary-button"
                      disabled={disabled || room.guessesThisTurn === 0}
                      onClick={() => void act({ type: 'end' })}
                    >
                      End turn <ArrowRight size={16} />
                    </button>
                  </div>
                )}
                {isGiver && (
                  <p className="center muted">
                    Your partner is guessing. Let the clue speak for itself.
                  </p>
                )}
                {!isGiver && keyView && (
                  <button className="text-button switch-back" onClick={() => setKeyView(false)}>
                    Switch to field board to guess <ArrowRight size={15} />
                  </button>
                )}
              </>
            ) : room.phase === 'sudden-death' ? (
              <div className="sudden-actions">
                <Skull size={22} />
                <div>
                  <strong>Use your earlier clues. Trust your instincts.</strong>
                  <p>
                    {room.partnerFinished
                      ? 'Your partner needs to make the remaining guesses.'
                      : 'You can guess now. Coordinate who goes next, not which word to choose.'}
                  </p>
                </div>
                {keyView && (
                  <button className="text-button" onClick={() => setKeyView(false)}>
                    Field board <ArrowRight size={15} />
                  </button>
                )}
              </div>
            ) : (
              <div className="waiting-clue">
                <Radio size={22} />
                <div>
                  <strong>Listening for your partner’s signal…</strong>
                  <p>Clues arrive here automatically. No need to refresh.</p>
                </div>
              </div>
            )}
          </section>
        )}
        <details className="game-details">
          <summary>{missionTitle} · Mission details and key legend</summary>
          <p>{subtitle}</p>
          <p>
            {missionTitle} · {room.settings.turns} time tokens · {room.settings.bystanders} starting
            bystander tokens. Without a bystander token, a bystander costs two time tokens.
          </p>
          {room.campaign && (
            <p>
              Campaign code: <strong>{room.campaign.code}</strong> ·{' '}
              {room.campaign.completed.length} cities completed.
            </p>
          )}
          <div className="key-legend">
            <span>
              <Fingerprint size={14} /> Agent
            </span>
            <span>
              <UserRound size={14} /> Bystander
            </span>
            <span>
              <Skull size={14} /> Assassin
            </span>
          </div>
          <p>
            Your private key keeps its original colors. Checkmarks show who found each agent. Found
            agents are safe for both players. Tap a word on the field board, then confirm.
          </p>
          {room.phase === 'clue' && isGiver && (
            <>
              <p>
                Give one meaning-based word and a number. No visible board words or their forms.
              </p>
              <button className="text-button" onClick={() => setPassing(true)} disabled={disabled}>
                Pass clues
              </button>
            </>
          )}
        </details>
      </div>
      <aside className="game-sidebar">
        <section className="panel partner-card">
          <span className="eyebrow">YOUR TEAMMATE</span>
          <div>
            <div className="avatar">
              <UserRound size={23} />
            </div>
            <span>
              <strong>{partner.name}</strong>
              <small>
                <span className={`status-dot ${partner.online ? 'online' : ''}`} />
                {partner.online ? 'Connected' : 'Reconnecting'}
              </small>
            </span>
            <Link size={18} />
          </div>
          <p>
            Different perspectives.
            <br />
            One shared mission.
          </p>
        </section>
        <section className="panel timer-panel">
          <div className="section-heading">
            <h2>Mission clock</h2>
            <Timer size={18} />
          </div>
          <div className="token-track">
            {Array.from({ length: room.settings.turns }, (_, i) => (
              <span
                key={i}
                className={`token ${i < room.timers.bystander ? 'bystander' : i < tokens ? 'safe' : 'spent'}`}
              >
                {i < room.timers.bystander ? (
                  <UserRound size={13} />
                ) : i < tokens ? (
                  <Check size={13} />
                ) : (
                  <span />
                )}
              </span>
            ))}
          </div>
          <p>
            {tokens} turns left · {room.timers.bystander} bystander tokens
          </p>
          {room.settings.bystanders < room.settings.turns && (
            <small>Without a bystander token, a mistake costs two turns.</small>
          )}
        </section>
        <section className="panel history-panel">
          <div className="section-heading">
            <h2>Mission log</h2>
            <History size={18} />
          </div>
          <MissionLog room={room} />
        </section>
      </aside>
      {selection && canGuess && (
        <Modal title="Make contact?" onClose={() => setSelected(null)}>
          <div className="guess-confirm">
            <span className="eyebrow">YOUR SELECTED WORD</span>
            <strong>{room.cards[selection.index].word}</strong>
            <p>
              {room.phase === 'sudden-death'
                ? 'One wrong guess ends the mission. Are you ready?'
                : 'This will reveal the word using your partner’s key.'}
            </p>
          </div>
          <div className="modal-actions">
            <button className="secondary-button" onClick={() => setSelected(null)}>
              Go back
            </button>
            <button
              className="primary-button"
              disabled={disabled}
              onClick={async () => {
                if (await act({ type: 'guess', index: selection.index })) setSelected(null);
              }}
            >
              <Fingerprint size={18} />
              Confirm guess
            </button>
          </div>
        </Modal>
      )}
      {passing && (
        <Modal title="Pass all future clues?" onClose={() => setPassing(false)}>
          <p>
            This is permanent for this mission. {partner.name} will give all remaining clues and you
            will guess. When neither player can give clues, sudden death begins.
          </p>
          <div className="modal-actions">
            <button className="secondary-button" onClick={() => setPassing(false)}>
              Keep giving clues
            </button>
            <button
              className="primary-button"
              disabled={disabled}
              onClick={async () => {
                if (await act({ type: 'pass' })) setPassing(false);
              }}
            >
              Pass clues
            </button>
          </div>
        </Modal>
      )}
      {showHistory && (
        <Modal title="Mission log" onClose={() => setShowHistory(false)}>
          <MissionLog room={room} />
        </Modal>
      )}
    </main>
  );
}

function MissionLog({ room }: { room: RoomView }) {
  return (
    <ol className="mission-log">
      {[...room.history].reverse().map((event) => (
        <li key={event.id} className={`event-${event.type}`}>
          <span className="event-icon">
            {event.type === 'clue' ? (
              <Radio size={14} />
            ) : event.type === 'agent' ? (
              <Fingerprint size={14} />
            ) : event.type === 'assassin' || event.type === 'lost' ? (
              <Skull size={14} />
            ) : event.type === 'bystander' ? (
              <UserRound size={14} />
            ) : (
              <Flag size={14} />
            )}
          </span>
          <div>
            {event.type === 'clue' ? (
              <>
                <small>
                  {event.seat === room.me ? 'You' : room.players[event.seat!]?.name} gave a clue
                </small>
                <strong>
                  {event.word} <span className="log-count">{event.count}</span>
                </strong>
              </>
            ) : (
              <p>{event.text}</p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function App() {
  const game = useRoom();
  const [rules, setRules] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [invite, setInvite] = useState(false);
  const { room, status, busy } = game;
  const disabled = busy || status !== 'ready';
  const lastEvent = room?.history.at(-1);

  return (
    <>
      {room ? (
        <div className={`app-shell ${room.phase === 'lobby' ? '' : 'playing'}`}>
          <header className="app-header">
            <Brand small />
            <div className="header-actions">
              <button
                className="room-chip"
                onClick={() => setInvite(true)}
                aria-label={`Room ${room.code}, show invite`}
              >
                <span>ROOM</span>
                <strong>{room.code}</strong>
                <ArrowUpRight size={14} />
              </button>
              <button
                className="icon-button"
                onClick={() => setRules(true)}
                aria-label="How to play"
              >
                <CircleHelp size={21} />
              </button>
              <button
                className="icon-button"
                onClick={() => setLeaving(true)}
                aria-label="Leave room"
              >
                <DoorOpen size={20} />
              </button>
            </div>
          </header>
          {room.phase === 'lobby' ? (
            <Lobby room={room} act={game.act} disabled={disabled} />
          ) : (
            <Game
              room={room}
              act={game.act}
              disabled={disabled}
              error={game.error}
              clearError={game.clearError}
            />
          )}
          <footer className="app-footer">
            <LockKeyhole size={12} />
            <span>
              A private mission for{' '}
              {room.players
                .map((p) => p?.name)
                .filter(Boolean)
                .join(' & ')}
              .
            </span>
          </footer>
        </div>
      ) : (
        <Landing
          initialCode={game.initialCode}
          enter={game.enter}
          disabled={disabled}
          busy={busy}
          onRules={() => setRules(true)}
        />
      )}
      {status !== 'ready' && (
        <div className="connection-banner" role="status">
          {status === 'offline' ? (
            <WifiOff size={17} />
          ) : (
            <LoaderCircle size={17} className="spin" />
          )}
          <span>
            {status === 'restoring'
              ? 'Restoring your private seat…'
              : status === 'offline'
                ? 'Connection lost. Your mission is saved.'
                : 'Connecting to mission control…'}
          </span>
          {status === 'offline' && <button onClick={game.reconnect}>Reconnect</button>}
        </div>
      )}
      {game.error && (!room || ['lobby', 'won', 'lost'].includes(room.phase)) && (
        <div className="error-toast" role="alert">
          <span>{game.error}</span>
          <button className="icon-button" onClick={game.clearError} aria-label="Dismiss error">
            <X size={18} />
          </button>
        </div>
      )}
      {game.storageWarning && (
        <div className="storage-warning" role="alert">
          This browser can’t save your seat. Keep this page open while playing.
        </div>
      )}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {lastEvent?.text ?? ''}
      </div>
      {rules && (
        <Modal title="Your mission, decoded." onClose={() => setRules(false)}>
          <Rules />
        </Modal>
      )}
      {invite && room && (
        <Modal title="Your private room" onClose={() => setInvite(false)}>
          <Invite code={room.code} />
        </Modal>
      )}
      {leaving && (
        <Modal title="Step away from the mission?" onClose={() => setLeaving(false)}>
          <p>
            Your seat and progress stay saved in this browser. Open this room’s link again to
            rejoin. Keep the room code handy.
          </p>
          <div className="modal-actions">
            <button className="secondary-button" onClick={() => setLeaving(false)}>
              Stay here
            </button>
            <button
              className="primary-button"
              onClick={() => {
                game.leave();
                setLeaving(false);
              }}
            >
              Leave room
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
