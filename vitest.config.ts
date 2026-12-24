import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    globalSetup: './src/test/globalSetup.ts',
    projects: [
      {
        // Unit tests: CAP's real query builders, with a stand-in for the service that would run them.
        test: {
          name: 'unit',
          globals: true,
          include: ['src/test/TypedCQL.cds-typer.test.ts'],
        },
      },
      {
        // Integration tests: real @sap/cds with in-memory SQLite, no mocks.
        test: {
          name: 'integration',
          globals: true,
          include: ['src/test/TypedCQL.integration.test.ts'],
        },
      },
      {
        // Type-level tests: compile-time only, no runtime execution.
        test: {
          name: 'types',
          globals: true,
          include: ['src/test/TypedCQL.types.test-d.ts'],
          typecheck: {
            enabled: true,
            only: true,
            // tsconfig.json leaves the tests out of the build, so the type tests need their own.
            tsconfig: './tsconfig.test.json',
          },
        },
      },
    ],
  },
});
