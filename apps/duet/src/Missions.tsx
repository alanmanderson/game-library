import { useEffect, useRef, useState } from 'react';
import { Copy, Flag, LockKeyhole } from 'lucide-react';
import { MISSIONS, missionSettings, unlockedMissions } from '../shared/missions';
import type { GameAction, RoomView } from '../shared/types';

type Props = {
  room: RoomView;
  act: (action: GameAction) => Promise<boolean>;
  disabled: boolean;
};

export function CampaignSetup({ room, act, disabled }: Props) {
  const [code, setCode] = useState(() => {
    try {
      return localStorage.getItem('duet.campaign.v1') ?? '';
    } catch {
      return '';
    }
  });
  const [copied, setCopied] = useState(false);
  const codeInput = useRef<HTMLInputElement>(null);
  const creator = room.me === 0;
  const campaignCode = room.campaign?.code;
  useEffect(() => {
    if (!campaignCode) return;
    try {
      localStorage.setItem('duet.campaign.v1', campaignCode);
    } catch {
      // Progress is stored on the server; the displayed code also works in a new browser.
    }
  }, [campaignCode]);

  if (room.campaign) {
    const campaign = room.campaign;
    return (
      <div className="campaign-card">
        <h3>
          <Flag size={17} /> Mission campaign
        </h3>
        <label htmlFor="campaign-code">Save your campaign code</label>
        <div className="campaign-code-row">
          <input
            id="campaign-code"
            ref={codeInput}
            readOnly
            value={campaign.code}
            onFocus={(event) => event.target.select()}
          />
          <button
            className="icon-button"
            aria-label="Copy campaign code"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(campaign.code);
                setCopied(true);
              } catch {
                codeInput.current?.focus();
                codeInput.current?.select();
              }
            }}
          >
            <Copy size={18} />
          </button>
        </div>
        <span role="status" className="fine-print">
          {copied ? 'Campaign code copied.' : ''}
        </span>
        <p>
          {campaign.completed.length} / {MISSIONS.length} cities completed.
        </p>
        <p className="fine-print">
          This is not a room code. In any new room, resume this campaign to keep your progress. No
          login needed.
        </p>
        {creator && (
          <button
            className="text-button"
            disabled={disabled}
            onClick={() => void act({ type: 'campaign', operation: 'leave' })}
          >
            Switch to quick play
          </button>
        )}
      </div>
    );
  }

  return (
    <details className="campaign-setup">
      <summary>Play a mission campaign</summary>
      <p>Start in Prague, then unlock connected cities together. Progress survives new rooms.</p>
      <button
        className="secondary-button"
        disabled={!creator || disabled}
        onClick={() => void act({ type: 'campaign', operation: 'create' })}
      >
        Start a campaign
      </button>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void act({ type: 'campaign', operation: 'join', code });
        }}
      >
        <label htmlFor="resume-campaign-code">Saved campaign code</label>
        <input
          id="resume-campaign-code"
          value={code}
          placeholder="8-character campaign code"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          maxLength={8}
          minLength={8}
          required
          disabled={!creator || disabled}
          onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z2-9]/g, ''))}
        />
        <button className="secondary-button" disabled={!creator || disabled || code.length !== 8}>
          Resume campaign
        </button>
      </form>
    </details>
  );
}

export function CityMissions({ room, act, disabled }: Props) {
  const completed = room.campaign?.completed ?? [];
  const unlocked = unlockedMissions(completed);
  return (
    <div className="city-missions">
      <label htmlFor="city-mission">City mission</label>
      <select
        id="city-mission"
        value={room.settings.missionId ?? 'prague'}
        disabled={room.me !== 0 || disabled}
        onChange={(event) => {
          const mission = MISSIONS.find((city) => city.id === event.target.value);
          if (mission) void act({ type: 'settings', settings: missionSettings(mission) });
        }}
      >
        {MISSIONS.map((city) => (
          <option
            key={city.id}
            value={city.id}
            disabled={!!room.campaign && !unlocked.has(city.id)}
          >
            {city.name} · {city.turns} / {city.bystanders}
            {completed.includes(city.id)
              ? ' · completed'
              : room.campaign && !unlocked.has(city.id)
                ? ' · locked'
                : ''}
          </option>
        ))}
      </select>
      <p className="fine-print">
        Time tokens / bystander tokens.
        {room.campaign
          ? ' Win an available city to unlock its connections. Completed cities can be replayed.'
          : 'Practice any city. Start a campaign above to save progress and unlock cities.'}
      </p>
      {room.campaign && (
        <details className="campaign-progress">
          <summary>Campaign progress</summary>
          <ul>
            {MISSIONS.map((city) => (
              <li key={city.id}>
                <span>
                  {city.name}{' '}
                  <small>
                    {city.turns}/{city.bystanders}
                  </small>
                </span>
                <span>
                  {completed.includes(city.id) ? (
                    'Completed'
                  ) : unlocked.has(city.id) ? (
                    'Available'
                  ) : (
                    <>
                      <LockKeyhole size={12} /> Locked
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
