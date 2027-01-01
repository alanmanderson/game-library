import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Room } from './game.js';
import type { Campaign } from '../shared/types.js';

const ROOM_LIFETIME = 30 * 24 * 60 * 60 * 1000;

export class RoomStore {
  private db: DatabaseSync;

  constructor(filename: string) {
    if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
    this.db = new DatabaseSync(filename);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        updated_at INTEGER NOT NULL,
        state TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS campaigns (
        code TEXT PRIMARY KEY,
        state TEXT NOT NULL
      );
    `);
    this.prune();
  }

  get(code: string): Room | null {
    const row = this.db.prepare('SELECT state, updated_at FROM rooms WHERE code = ?').get(code);
    if (!row || Number(row.updated_at) < Date.now() - ROOM_LIFETIME) return null;
    return JSON.parse(String(row.state)) as Room;
  }

  getCampaign(code: string): Campaign | null {
    const row = this.db.prepare('SELECT state FROM campaigns WHERE code = ?').get(code);
    return row ? (JSON.parse(String(row.state)) as Campaign) : null;
  }

  campaignCount(): number {
    return Number(this.db.prepare('SELECT COUNT(*) AS count FROM campaigns').get()!.count);
  }

  save(room: Room, newCampaign?: Campaign) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (newCampaign) {
        this.db
          .prepare('INSERT INTO campaigns (code, state) VALUES (?, ?)')
          .run(newCampaign.code, JSON.stringify(newCampaign));
      }
      if (room.phase === 'won' && room.campaignCode && room.settings.missionId) {
        const campaign = this.getCampaign(room.campaignCode);
        if (campaign && !campaign.completed.includes(room.settings.missionId)) {
          campaign.completed.push(room.settings.missionId);
          this.db
            .prepare('UPDATE campaigns SET state = ? WHERE code = ?')
            .run(JSON.stringify(campaign), campaign.code);
        }
      }
      this.db
        .prepare(
          'INSERT INTO rooms (code, updated_at, state) VALUES (?, ?, ?) ON CONFLICT(code) DO UPDATE SET updated_at = excluded.updated_at, state = excluded.state',
        )
        .run(room.code, room.updatedAt, JSON.stringify(room));
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  count(): number {
    return Number(this.db.prepare('SELECT COUNT(*) AS count FROM rooms').get()!.count);
  }

  prune() {
    this.db.prepare('DELETE FROM rooms WHERE updated_at < ?').run(Date.now() - ROOM_LIFETIME);
  }

  close() {
    this.db.close();
  }
}
