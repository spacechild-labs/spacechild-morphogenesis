// Run every tests/*.test.mjs with the Node test runner. No dependencies.
//   node tests/run.mjs            all tests
//   node tests/run.mjs info       only files whose name contains "info"

import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const dir = dirname(fileURLToPath(import.meta.url));
const filter = process.argv[2] || '';
const files = readdirSync(dir)
  .filter((f) => f.endsWith('.test.mjs') && f.includes(filter))
  .sort()
  .map((f) => join(dir, f));

if (!files.length) {
  console.error('No test files match "' + filter + '".');
  process.exit(1);
}

const res = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
process.exit(res.status === null ? 1 : res.status);
