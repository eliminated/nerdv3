import type { Database } from '../db/connection.js';
import { localUserId, newId } from '../ids.js';
import { fromEpochSeconds, toEpochSeconds } from '../time.js';
import type { SubjectRepository, SubjectRow } from './ports.js';
import {
  normaliseColor,
  normaliseSource,
  normaliseSourceName,
  normaliseSubjectName,
} from './rules.js';
import { withTranslatedErrors } from '../db/sqlite-errors.js';

interface RawSubject {
  id: string;
  name: string;
  color: string | null;
  source: string;
  source_name: string | null;
  archived: number;
  created_at: number;
}

function toRow(r: RawSubject): SubjectRow {
  return {
    id: r.id,
    name: r.name,
    color: r.color,
    source: r.source,
    sourceName: r.source_name,
    // Stored as INTEGER 0/1 with a CHECK; exposed as a boolean so no caller
    // has to know that.
    archived: r.archived === 1,
    createdAt: fromEpochSeconds(r.created_at),
  };
}

const SELECT_COLUMNS = `id, name, color, source, source_name, archived, created_at`;

export class SqliteSubjectRepository implements SubjectRepository {
  constructor(
    private readonly db: Database,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async create(a: {
    name: string;
    color?: string | null;
    source?: string;
    sourceName?: string | null;
  }): Promise<string> {
    // Every field, not just the name. Validated BEFORE the id is minted, so a
    // refusal costs nothing and leaves no gap in the id sequence.
    const name = normaliseSubjectName(a.name);
    const color = normaliseColor(a.color);
    const source = normaliseSource(a.source);
    const sourceName = normaliseSourceName(a.sourceName);
    const id = newId();
    const ts = toEpochSeconds(this.now());
    withTranslatedErrors(() =>
      this.db
        .prepare(
          `INSERT INTO subjects
           (id, user_id, name, color, source, source_name, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(id, localUserId, name, color, source, sourceName, ts, ts),
    );
    return id;
  }

  async update(
    id: string,
    a: { name: string; color: string | null; source: string; sourceName: string | null },
  ): Promise<void> {
    // All four, not just the name. Normalising only the name here meant the
    // validation a subject passed on creation could be undone by editing it.
    // Every value is computed before the statement runs, so a refusal cannot
    // leave a half-written row.
    const name = normaliseSubjectName(a.name);
    const color = normaliseColor(a.color);
    const source = normaliseSource(a.source);
    const sourceName = normaliseSourceName(a.sourceName);
    this.db
      .prepare(
        `UPDATE subjects
            SET name = ?, color = ?, source = ?, source_name = ?, updated_at = ?
          WHERE id = ?`,
      )
      .run(name, color, source, sourceName, toEpochSeconds(this.now()), id);
    return;
  }

  async setArchived(id: string, archived: boolean): Promise<void> {
    // node:sqlite refuses to bind a JS boolean (probed 2026-07-27), and schema
    // v1 stores this as INTEGER 0/1 anyway.
    this.db
      .prepare(`UPDATE subjects SET archived = ?, updated_at = ? WHERE id = ?`)
      .run(archived ? 1 : 0, toEpochSeconds(this.now()), id);
    return;
  }

  async remove(id: string): Promise<void> {
    const ts = toEpochSeconds(this.now());
    this.db
      .prepare(`UPDATE subjects SET deleted_at = ?, updated_at = ? WHERE id = ?`)
      .run(ts, ts, id);
    return;
  }

  async list(opts: { archived?: boolean } = {}): Promise<SubjectRow[]> {
    const rows = this.db
      .prepare(
        `SELECT ${SELECT_COLUMNS}
           FROM subjects
          WHERE deleted_at IS NULL AND archived = ?
          ORDER BY created_at DESC, id DESC`,
      )
      .all<RawSubject>(opts.archived === true ? 1 : 0);
    return rows.map(toRow);
  }
}
