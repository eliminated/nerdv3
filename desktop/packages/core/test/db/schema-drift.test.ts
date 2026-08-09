import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, expect, test } from 'vitest';

import { openDatabase, readSchemaSql, SchemaDriftError } from '../../src/db/connection.js';
import { nodeSqliteDriver } from '../../src/db/driver.js';

/**
 * THE LIVE-DATABASE HALF OF THE SCHEMA FREEZE (P31D).
 *
 * `schema.test.ts` guards a database this process just created from
 * `schema.sql`, which answers "does the file say what data-model.md says". It
 * cannot answer the other question, and it is the one that matters on a user's
 * machine: **does the file ON DISK still have the shape the frozen schema
 * declares?**
 *
 * `openDatabase` execs `schema.sql` on every open, and every statement in it is
 * `IF NOT EXISTS`. So an existing database that has drifted — a column added by
 * a hand-run `ALTER TABLE`, a table left behind by an abandoned experiment, an
 * index quietly dropped — is neither repaired nor reported. Every query keeps
 * working until one silently does not, against real study history with no
 * backup taken because nothing looked wrong.
 *
 * This is what the retired drift guards did in the Flutter build (the drift
 * schema dump plus the branch-vs-main snapshot diff). Those retired with the
 * Flutter app, and the V3-A schema test says in its own header that this half
 * is owed.
 */

const dirs: string[] = [];

function drifted(mutations: string[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'nerdyapp-drift-'));
  dirs.push(dir);
  const file = join(dir, 'nerdyapp.db');
  // Built the way a real one is — schema.sql applied verbatim — and THEN
  // mutated, so the drift is a change to a real database rather than a
  // hand-written imitation of one.
  const raw = nodeSqliteDriver(file);
  try {
    raw.exec(readSchemaSql());
    for (const sql of mutations) raw.exec(sql);
  } finally {
    // In a `finally` because a mutation that throws would otherwise leak the
    // handle and lock the file — on Windows that makes the CLEANUP of every
    // later test fail too, so one bad SQL string reads as six broken tests.
    raw.close();
  }
  return file;
}

afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs.length = 0;
});

test('a database created from the frozen schema opens', () => {
  // The guard must not fire on the ordinary case, or it is an outage rather
  // than a guard. Fails if the comparison is stricter than SQLite's own
  // round-trip — e.g. if it compares raw text without normalising whitespace.
  const file = drifted([]);
  const db = openDatabase({ file });
  expect(db.prepare('SELECT COUNT(*) AS n FROM users').get<{ n: number }>()?.n).toBe(0);
  db.close();
});

test('a first-run database, created by this open, is not called drift', () => {
  // The file does not exist yet, so the guard sees an empty sqlite_master
  // BEFORE the schema is applied and the full set after. Fails if the check
  // runs against the wrong side of the exec — first launch would refuse to
  // start, which is the worst possible false positive.
  const dir = mkdtempSync(join(tmpdir(), 'nerdyapp-fresh-'));
  dirs.push(dir);
  const db = openDatabase({ file: join(dir, 'nerdyapp.db') });
  db.close();
});

test('an ADDED COLUMN is refused, naming the table', () => {
  // The realistic one: `ALTER TABLE ... ADD COLUMN` is the single change the
  // migration law does allow later, so it is exactly what someone will run by
  // hand against a live file — and after it, this build's INSERTs and the
  // file's shape disagree with nothing to say so.
  const file = drifted(['ALTER TABLE "subjects" ADD COLUMN "weekly_target" INTEGER NULL']);
  expect(() => openDatabase({ file })).toThrow(SchemaDriftError);
  expect(() => openDatabase({ file })).toThrow(/subjects/);
});

test('an ADDED TABLE is refused', () => {
  // The failure mode the retired drift verifier had at its defaults
  // (`validateDropped: false` caught an added column but not an added table).
  // Fails if the comparison only walks the tables the frozen schema names.
  const file = drifted(['CREATE TABLE "scratch" ("id" TEXT NOT NULL)']);
  expect(() => openDatabase({ file })).toThrow(SchemaDriftError);
  expect(() => openDatabase({ file })).toThrow(/scratch/);
});

test('a DROPPED INDEX is refused', () => {
  // `CREATE INDEX IF NOT EXISTS` would recreate it, so this one repairs itself
  // — but silently, and only if the drift is exactly this. It is reported
  // because the interesting fact is that the file was modified at all: an
  // index someone dropped by hand is evidence of a database this build should
  // not assume it understands.
  const file = drifted(['DROP INDEX "idx_sessions_user_time"']);
  expect(() => openDatabase({ file })).toThrow(SchemaDriftError);
});

test('a TRIGGER planted in the file is refused', () => {
  // schema.test.ts asserts v1 declares no triggers, because a trigger can write
  // a table from inside the database itself — including the interruption log,
  // whose single-writer confinement is a privacy guarantee enforced by scanning
  // SOURCE. No source scan can see a trigger. Fails if the comparison looks at
  // tables and indexes only.
  const file = drifted([
    `CREATE TRIGGER "leak" AFTER INSERT ON "sessions" BEGIN
       INSERT INTO "interruptions" ("id", "session_id", "kind", "occurred_at")
       VALUES (hex(randomblob(8)), NEW."id", 'app_switch', 0);
     END`,
  ]);
  expect(() => openDatabase({ file })).toThrow(SchemaDriftError);
  expect(() => openDatabase({ file })).toThrow(/leak/);
});

test('a VIEW planted in the file is refused', () => {
  // The read-side twin: a view lets a reader select the event log without ever
  // naming the table, which is precisely what the write-confinement guard
  // matches on.
  const file = drifted(['CREATE VIEW "peek" AS SELECT * FROM "interruptions"']);
  expect(() => openDatabase({ file })).toThrow(SchemaDriftError);
  expect(() => openDatabase({ file })).toThrow(/peek/);
});

test('the refusal names every difference, not just the first', () => {
  // A user handed one problem at a time fixes one, relaunches, and is refused
  // again. Fails if the check throws on the first mismatch it finds.
  const file = drifted([
    'CREATE TABLE "scratch_a" ("id" TEXT NOT NULL)',
    'CREATE TABLE "scratch_b" ("id" TEXT NOT NULL)',
  ]);
  expect(() => openDatabase({ file })).toThrow(/scratch_a[\s\S]*scratch_b|scratch_b[\s\S]*scratch_a/);
});

test('the check can be waived explicitly, and only explicitly', () => {
  // The backup path opens a database precisely BECAUSE something may be wrong
  // with it, and a tool that refuses to read a damaged file is the opposite of
  // a rescue. The waiver is a named argument at the call site, never an
  // environment variable — an env var is a global that turns the guard off for
  // the product too.
  const file = drifted(['CREATE TABLE "scratch" ("id" TEXT NOT NULL)']);
  const db = openDatabase({ file, allowSchemaDrift: true });
  expect(db.prepare('SELECT COUNT(*) AS n FROM users').get<{ n: number }>()?.n).toBe(0);
  db.close();
});

test('an EMPTY schema declares no expectation, so nothing is drift', () => {
  // `openDatabase({ file, schemaSql: '' })` means "open this file and create
  // nothing" — it is how the backup tests prove their rows came from the backup
  // rather than from the open. Fails if the guard compares a real database
  // against an empty reference and calls all seven tables unexpected, which is
  // what it did until the whole suite ran.
  const file = drifted([]);
  const db = openDatabase({ file, schemaSql: '' });
  expect(db.prepare('SELECT COUNT(*) AS n FROM users').get<{ n: number }>()?.n).toBe(0);
  db.close();
});

test('SchemaDriftError carries the differences as data', () => {
  // So a caller can render them rather than parse a sentence. Fails if the
  // detail lives only in the message string.
  const file = drifted(['CREATE TABLE "scratch" ("id" TEXT NOT NULL)']);
  try {
    openDatabase({ file });
    expect.unreachable('the drifted database must be refused');
  } catch (error) {
    expect(error).toBeInstanceOf(SchemaDriftError);
    const differences = (error as SchemaDriftError).differences;
    expect(differences).toEqual([expect.stringContaining('scratch')]);
  }
});
