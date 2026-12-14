import type { Config } from 'jest';
import nextJest from 'next/jest.js';

const createJestConfig = nextJest({
  dir: '.',
});

const sharedConfig: Config = {
  clearMocks: true,
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/app/$1',
  },
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testEnvironment: 'node',
  testEnvironmentOptions: {
    // jsdom resolves the "browser" export condition by default, which points
    // packages such as @aws-sdk/core at untranspiled ESM builds that Jest
    // cannot parse. Resolve the Node builds instead, matching the "node"
    // environment used by the rest of the suite.
    customExportConditions: ['node'],
  },
};

const unitConfig: Config = {
  ...sharedConfig,
  displayName: 'unit',
  setupFiles: ['<rootDir>/jest.unit.setup.ts'],
  testMatch: ['**/*.test.[jt]s?(x)'],
  testPathIgnorePatterns: ['\\.integration\\.test\\.[jt]sx?$'],
};

const integrationConfig: Config = {
  ...sharedConfig,
  displayName: 'integration',
  testMatch: ['**/*.integration.test.[jt]s?(x)'],
};

export default async (): Promise<Config> => ({
  coverageProvider: 'v8',
  projects: [
    await createJestConfig(unitConfig)(),
    await createJestConfig(integrationConfig)(),
  ],
});
