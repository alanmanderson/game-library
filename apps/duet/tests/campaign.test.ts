import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyAction, createRoom, validateSettings } from '../server/game';
import { RoomStore } from '../server/store';
import type { Campaign, Settings } from '../shared/types';

const campaign: Campaign = { code: 'CAMP2345', completed: [] };
const cairo: Settings = { difficulty: 'mission', missionId: 'cairo', turns: 99, bystanders: 99 };

describe('city missions and campaigns', () => {
  it('uses authoritative city budgets and allows city practice without a campaign', () => {
    const room = createRoom('ABC234', 'Fox', 'hash');
    const next = applyAction(room, 0, { type: 'settings', settings: cairo }, room.revision);
    expect(next.settings).toEqual({
      difficulty: 'mission',
      missionId: 'cairo',
      turns: 9,
      bystanders: 5,
    });
    expect(() => validateSettings({ ...cairo, missionId: 'missing' })).toThrow('city mission');
    expect(room.settings.difficulty).toBe('standard');
  });

  it('enforces campaign unlocks, host ownership, and the lobby boundary', () => {
    let room = createRoom('ABC234', 'Fox', 'hash');
    room.players[1] = { name: 'Owl', tokenHash: 'other-hash' };
    room = applyAction(room, 0, { type: 'campaign', operation: 'create' }, 0, campaign);
    expect(room.settings.missionId).toBe('prague');
    expect(() =>
      applyAction(room, 0, { type: 'settings', settings: cairo }, room.revision, campaign),
    ).toThrow('unlocked city');
    expect(() =>
      applyAction(room, 1, { type: 'campaign', operation: 'leave' }, room.revision, campaign),
    ).toThrow('room creator');
    expect(() =>
      applyAction(room, 0, { type: 'campaign', operation: 'leave' }, 0, campaign),
    ).toThrow('board changed');
    const progressed = { ...campaign, completed: ['prague'] };
    room = applyAction(room, 0, { type: 'settings', settings: cairo }, room.revision, progressed);
    room = applyAction(room, 0, { type: 'start', firstGiver: 0 }, room.revision, progressed);
    expect(room.timers).toMatchObject({ safe: 4, bystander: 5 });
    expect(() =>
      applyAction(room, 0, { type: 'campaign', operation: 'leave' }, room.revision, progressed),
    ).toThrow('before starting');
  });

  it('merges completed cities once and preserves progress after rooms expire and storage restarts', () => {
    const directory = mkdtempSync(join(tmpdir(), 'duet-campaign-test-'));
    const filename = join(directory, 'rooms.sqlite');
    let store = new RoomStore(filename);
    try {
      const first = createRoom('ABC234', 'Fox', 'hash');
      first.campaignCode = campaign.code;
      first.settings = { difficulty: 'mission', missionId: 'prague', turns: 9, bystanders: 9 };
      first.phase = 'lost';
      store.save(first, campaign);
      expect(store.getCampaign(campaign.code)?.completed).toEqual([]);
      first.phase = 'won';
      first.suddenDeath = true;
      store.save(first);
      store.save(first);
      const second = structuredClone(first);
      second.code = 'DEF234';
      second.settings = validateSettings(cairo);
      store.save(second);
      store.save(first);
      expect(store.getCampaign(campaign.code)?.completed).toEqual(['prague', 'cairo']);
      first.updatedAt = second.updatedAt = Date.now() - 31 * 24 * 60 * 60 * 1000;
      store.save(first);
      store.save(second);
      store.close();
      store = new RoomStore(filename);
      expect(store.count()).toBe(0);
      expect(store.getCampaign(campaign.code)?.completed).toEqual(['prague', 'cairo']);
      const fresh = createRoom('GHJ234', 'Fox', 'new-hash');
      const resumed = applyAction(
        fresh,
        0,
        { type: 'campaign', operation: 'join', code: campaign.code },
        0,
        store.getCampaign(campaign.code),
      );
      expect(resumed.campaignCode).toBe(campaign.code);
      expect(resumed.settings.missionId).not.toBe('prague');
    } finally {
      store.close();
      rmSync(directory, { recursive: true });
    }
  });
});
