// Write the E1 and E2 preset manifests and their input files to experiments/manifests/.
//   node tools/sweep/write-manifests.mjs
// Each manifest is one JSON object on indented lines; <id>.inputs.json sits beside it, which is
// where the command-line tool looks for the inputs of <id>.json.
// The presets carry the digest of protocol e1-e2-v0.1 for its measure definitions. They are on development
// seeds and are not protocol runs; round one itself is a dry run, excluded from evidence. OWNER: builder C.

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { E1_PRESETS, E2_PRESETS } from '../../src/kernel/laws/presets.js';

const dir = join(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'), 'experiments', 'manifests');
mkdirSync(dir, { recursive: true });
for (const p of [...E1_PRESETS, ...E2_PRESETS]) {
  writeFileSync(join(dir, p.id + '.json'), JSON.stringify(p.manifest, null, 2) + '\n');
  writeFileSync(join(dir, p.id + '.inputs.json'), JSON.stringify(p.inputs, null, 2) + '\n');
  console.log('wrote ' + p.id);
}
