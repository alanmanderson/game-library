import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Room } from './game.js';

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
    `);
    this.prune();
  }

  get(code: string): Room | null {
    const row = this.db.prepare('SELECT state, updated_at FROM rooms WHERE code = ?').get(code);
    if (!row || Number(row.updated_at) < Date.now() - ROOM_LIFETIME) return null;
    return JSON.parse(String(row.state)) as Room;
  }

  save(room: Room) {
    this.db
      .prepare(
        'INSERT INTO rooms (code, updated_at, state) VALUES (?, ?, ?) ON CONFLICT(code) DO UPDATE SET updated_at = excluded.updated_at, state = excluded.state',
      )
      .run(room.code, room.updatedAt, JSON.stringify(room));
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
