/**
 * Global test setup: mock CAP's `cds.ql` builders and cds.db so the TypedCQL
 * can be exercised without a real CAP runtime.
 *
 * Each CAP statement builder (`SELECT.from(...)`, `INSERT.into(...).entries(...)`, …)
 * returns a chainable query object. We represent that as a simple object whose methods
 * all return itself, and then inject a `_capturedQuery` reference so tests can inspect
 * what was built without actually running anything against a database.
 */

import { vi } from 'vitest';

/** Create a minimal, chainable query-builder stub. */
function makeQuery(tag: string) {
  const q: Record<string, unknown> & { _tag: string } = { _tag: tag };
  const chain = (..._args: unknown[]) => q;
  q.from = chain;
  q.into = chain;
  q.where = chain;
  q.columns = chain;
  q.orderBy = chain;
  q.limit = chain;
  q.set = chain;
  q.entries = chain;
  return q;
}

const selectQuery = makeQuery('SELECT');
const insertQuery = makeQuery('INSERT');
const upsertQuery = makeQuery('UPSERT');
const updateQuery = makeQuery('UPDATE');
const deleteQuery = makeQuery('DELETE');

// Expose the queries so tests can inspect / reset them.
export const queries = { selectQuery, insertQuery, upsertQuery, updateQuery, deleteQuery };

// Stand-ins for CAP's builders on `cds.ql`, which TypedCQL uses instead of the globals.
export const mockQl = {
  SELECT: { from: (..._args: unknown[]) => selectQuery },
  INSERT: { into: (..._args: unknown[]) => insertQuery },
  UPSERT: { into: (..._args: unknown[]) => upsertQuery },
  UPDATE: { entity: (..._args: unknown[]) => updateQuery },
  DELETE: { from: (..._args: unknown[]) => deleteQuery },
};

// Mock cds module — vi.mock hoisting won't work from setup files, so we monkey-patch
// the module cache after the fact. Tests that need a specific cds.db.run result
// should set mockCdsDb.run's implementation before calling the method under test.
export const mockCdsDb = { run: vi.fn() };
export const mockCdsEnv: { query?: { limit?: { max?: number } } } = {};

vi.mock('@sap/cds', () => ({
  default: { db: mockCdsDb, ql: mockQl, get env() { return mockCdsEnv; } },
}));
