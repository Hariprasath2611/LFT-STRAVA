const path = require('node:path');

/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  testMatch: ['**/*.spec.ts'],
  clearMocks: true,
  transform: {
    '^.+\\.tsx?$': [
      require.resolve('ts-jest', { paths: [path.resolve(__dirname, '../api')] }),
      {
        tsconfig: {
          module: 'commonjs',
          target: 'ES2022',
          esModuleInterop: true,
          strict: true,
          skipLibCheck: true,
          types: ['jest', 'node'],
          typeRoots: [
            path.resolve(__dirname, '../api/node_modules/@types'),
            path.resolve(__dirname, '../../node_modules/@types'),
          ],
        },
      },
    ],
  },
};
