import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { nodeSqliteDriver, type SqliteDriver } from './driver.js';

export interface Database extends SqliteDriver {
  /**
   * Runs `fn` inside a SAVEPOINT, committing on return and rolling back on
   * throw. Savepoints rather than BEGIN because SQLite cannot nest BEGIN: a
   * caller wrapping two repository calls would otherwise deadlock the ones
   * that already transact internally. At the top level a savepoint opens an
   * implicit transaction, so the atomicity is the same.
   *
   * `fn` MUST be synchronous. An async callback is refused at runtime, because
   * it would silently destroy the atomicity this method exists to provide: the
   * callback returns a pending promise, `RELEASE` runs immediately, and a later
   * throw becomes a rejection the synchronous `catch` never sees — so no
   * rollback ever happens and half-written state is committed. The concurrent
   * case is worse still, since two overlapping async transactions would both
   * allocate the same savepoint name.
   *
   * This matters because the Dart original is `_db.transaction(() async {…})`,
   * so the natural port of any future caller is exactly the broken shape.
   */
  transaction<T>(fn: () => T extends PromiseLike<unknown> ? never : T): T;
}

/**
 * The frozen schema, read from the committed .sql file rather than duplicated
 * into a string constant — there is exactly one source of truth (V3 spec §4.1),
 * and it was transcribed byte-faithfully from the live database.
 *
 * V3-B owns getting this into an Electron bundle; `openDatabase({ schemaSql })`
 * is the seam for supplying it another way.
 */
export function readSchemaSql(): string {
  return readFileSync(fileURLToPath(new URL('./schema.sql', import.meta.url)), 'utf8');
}

/** One row of `sqlite_master`, reduced to what the freeze cares about. */
interface SchemaObject {
  type: string;
  name: string;
  sql: string;
}

/**
 * SQLite stores the CREATE text verbatim, so two byte-different spellings of
 * the same object would read as drift. Only whitespace is normalised — nothing
 * that could make a real difference invisible.
 */
const normalise = (sql: string): string => sql.replace(/\s+/g, ' ').trim();

function schemaObjects(driver: SqliteDriver): SchemaObject[] {
  return driver
    .prepare(
      // `sql IS NOT NULL` drops the implicit indexes SQLite creates for UNIQUE
      // columns: they are consequences of a table definition already being
      // compared, and they carry no CREATE text of their own.
      `SELECT type, name, sql FROM sqlite_master
       WHERE name NOT LIKE 'sqlite_%' AND sql IS NOT NULL
       ORDER BY type, name`,
    )
    .all<{ type: string; name: string; sql: string }>()
    .map((r) => ({ type: r.type, name: r.name, sql: normalise(r.sql) }));
}

/**
 * The shape a database built from THIS text has, computed rather than written
 * down.
 *
 * Deriving the expectation from `schema.sql` is what makes this a live-file
 * check rather than a restatement: the two sides are the frozen text and the
 * bytes on the user's disk, and only the second one can drift.
 * `schema.test.ts` holds the other half — the hand-written expectations that
 * keep `schema.sql` itself honest against data-model.md.
 */
function referenceObjects(schemaSql: string): SchemaObject[] {
  const reference = nodeSqliteDriver(':memory:');
  try {
    reference.exec(schemaSql);
    return schemaObjects(reference);
  } finally {
    reference.close();
  }
}

/** Refusal to open a database whose shape is not the frozen schema's. */
export class SchemaDriftError extends Error {
  constructor(
    readonly differences: string[],
    readonly file: string,
  ) {
    super(
      `the database at ${file} does not match frozen schema v1:\n  ${differences.join('\n  ')}\n` +
        `Opening it anyway risks writing against a shape this build does not understand. ` +
        `Back the file up before changing anything; openDatabase({ allowSchemaDrift: true }) ` +
        `reads it as-is for exactly that purpose.`,
    );
    this.name = 'SchemaDriftError';
  }
}

function describeDrift(actual: SchemaObject[], expected: SchemaObject[]): string[] {
  const key = (o: SchemaObject): string => `${o.type} ${o.name}`;
  const byKey = new Map(expected.map((o) => [key(o), o]));
  const seen = new Set<string>();
  const differences: string[] = [];

  for (const object of actual) {
    const k = key(object);
    seen.add(k);
    const match = byKey.get(k);
    if (match === undefined) {
      differences.push(`unexpected ${object.type} "${object.name}"`);
    } else if (match.sql !== object.sql) {
      differences.push(`${object.type} "${object.name}" has a different definition`);
    }
  }
  for (const object of expected) {
    if (!seen.has(key(object))) differences.push(`missing ${object.type} "${object.name}"`);
  }
  // Every difference, not the first: a user handed one problem at a time fixes
  // it, relaunches, and is refused again.
  return differences;
}

export function openDatabase(
  opts: { file?: string; schemaSql?: string; allowSchemaDrift?: boolean } = {},
): Database {
  const driver = nodeSqliteDriver(opts.file ?? ':memory:');
  const schemaSql = opts.schemaSql ?? readSchemaSql();

  /*
   * THE DRIFT CHECK, and why it reads the file BEFORE applying the schema.
   *
   * Every statement in schema.sql is `IF NOT EXISTS`, so applying it to a
   * drifted database neither repairs nor reveals the drift — and it would
   * silently recreate a dropped index, hiding the one piece of evidence that
   * the file had been modified at all. The state that matters is the state on
   * disk at open.
   *
   * An empty sqlite_master means first launch: there is nothing to compare, and
   * refusing there would be the worst possible false positive.
   */
  const existing = schemaObjects(driver);
  // An EMPTY schema declares no expectation, so there is nothing to check —
  // `openDatabase({ file, schemaSql: '' })` means "open this file and create
  // nothing", which is how the backup tests prove their rows came from the
  // backup rather than from this call. Comparing a real database against an
  // empty reference would call every one of its objects unexpected: a bug in
  // the guard, not drift in the file. Caught by running the suite, not by
  // reading it.
  const declaresSchema = schemaSql.trim() !== '';
  if (declaresSchema && existing.length > 0 && opts.allowSchemaDrift !== true) {
    const differences = describeDrift(existing, referenceObjects(schemaSql));
    if (differences.length > 0) {
      // Closed before throwing: an open handle keeps a Windows file locked, so
      // a caller that catches this could not then back the file up or move it.
      driver.close();
      throw new SchemaDriftError(differences, opts.file ?? ':memory:');
    }
  }

  driver.exec(schemaSql);

  let depth = 0;
  return {
    ...driver,
    transaction<T>(fn: () => T extends PromiseLike<unknown> ? never : T): T {
      const name = `sp_${String(depth)}`;
      depth += 1;
      driver.exec(`SAVEPOINT ${name}`);
      try {
        const result = fn() as T;
        // Enforced at RUNTIME, not only in the type: the V3-B IPC boundary
        // erases types, and a `Promise` reaching here means the work is still
        // in flight while we are about to RELEASE. Roll back rather than
        // commit a transaction whose body has not finished.
        if (typeof (result as { then?: unknown } | null)?.then === 'function') {
          // Neutralise the orphan before throwing. We are abandoning a promise
          // that is still running, and when it settles nothing will be
          // listening — an unhandled rejection takes the whole process down in
          // Node, turning a clear misuse error into a crash somewhere else
          // entirely. The callback's own failure is a consequence of the misuse
          // we are about to report, so swallowing it loses nothing.
          void (result as PromiseLike<unknown>).then(
            () => undefined,
            () => undefined,
          );
          throw new TypeError(
            'transaction(fn) requires a SYNCHRONOUS callback: an async one returns ' +
              'before its work is done, so RELEASE would commit half-written state ' +
              'and a later throw could never roll it back.',
          );
        }
        driver.exec(`RELEASE ${name}`);
        return result;
      } catch (error) {
        // ROLLBACK TO leaves the savepoint on the stack; RELEASE pops it.
        // Without the second statement a caught inner failure would leave the
        // outer transaction holding a stale savepoint name.
        driver.exec(`ROLLBACK TO ${name}`);
        driver.exec(`RELEASE ${name}`);
        throw error;
      } finally {
        depth -= 1;
      }
    },
  };
}
