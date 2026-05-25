/**
 * Global test setup: mock CAP ambient globals and cds.db so the BaseRepository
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

// CAP ambient globals injected into the global scope.
(globalThis as Record<string, unknown>).SELECT = Object.assign(
  (..._args: unknown[]) => selectQuery,
  { from: (..._args: unknown[]) => selectQuery },
);
(globalThis as Record<string, unknown>).INSERT = Object.assign(
  (..._args: unknown[]) => insertQuery,
  { into: (..._args: unknown[]) => insertQuery },
);
(globalThis as Record<string, unknown>).UPSERT = Object.assign(
  (..._args: unknown[]) => upsertQuery,
  { into: (..._args: unknown[]) => upsertQuery },
);
(globalThis as Record<string, unknown>).UPDATE = Object.assign(
  (..._args: unknown[]) => updateQuery,
  { entity: (..._args: unknown[]) => updateQuery },
);
(globalThis as Record<string, unknown>).DELETE = Object.assign(
  (..._args: unknown[]) => deleteQuery,
  { from: (..._args: unknown[]) => deleteQuery },
);

// Mock cds module — vi.mock hoisting won't work from setup files, so we monkey-patch
// the module cache after the fact. Tests that need a specific cds.db.run result
// should set mockCdsDb.run's implementation before calling the method under test.
export const mockCdsDb = { run: vi.fn() };
export const mockCdsEnv: { query?: { limit?: { max?: number } } } = {};

vi.mock('@sap/cds', () => ({
  default: { db: mockCdsDb, get env() { return mockCdsEnv; } },
}));
