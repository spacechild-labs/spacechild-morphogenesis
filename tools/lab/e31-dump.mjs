// Print the frames of E3.1 runs as digests, to compare this program with another one. Development work, not evidence.
//
//   node tools/lab/e31-dump.mjs --from dd01f000 --count 20 [--control none|no-meeting|no-bound|turned|all]
//
// One JSON line per run, in order of seed, then control, then side:
//   {"seed":"dd01f000","side":"a","control":"none","frames":["<sha256 of the text of frame 0>", ...]}
// The text of a frame is the one of docs/E31.md, section 2, as UTF-8 with no line break; the digest is 64 hex
// digits. Every run has all its frames: tick 15 is the last feed, 200 ticks follow, so frames 0 to 216.
// Only practice seeds dd01f000 to dd01ffff. The test block is refused unless --test-block is given.
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

import { runFrames, serialize } from '../../src/kernel/e31/crowded.js';
import { checkMeetingSeed, meetingPair } from '../../src/kernel/e31/meeting.js';
import { hexToSeed, seedToHex } from '../../src/prng.js';

const CONTROLS = Object.freeze({ none: {}, 'no-meeting': { noMeeting: true }, 'no-bound': { noBound: true }, turned: { turned: true } });

function readArgs(argv) {
  const out = { from: null, count: 1, control: 'none', testBlock: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--test-block') { out.testBlock = true; continue; }
    if (!['--from', '--count', '--control'].includes(a)) throw new Error('unknown argument ' + a);
    const v = argv[++i];
    if (v === undefined) throw new Error(a + ' needs a value');
    if (a === '--count') {
      if (!/^[1-9][0-9]{0,3}$/.test(v)) throw new Error('--count is a whole number from 1 to 9999');
      out.count = Number(v);
    } else out[a.slice(2)] = v;
  }
  if (out.from === null) throw new Error('--from <first seed> is needed');
  if (out.control !== 'all' && !Object.hasOwn(CONTROLS, out.control)) throw new Error('--control is one of ' + Object.keys(CONTROLS).join(', ') + ', all');
  return out;
}

function main(argv) {
  const args = readArgs(argv);
  const options = { testBlock: args.testBlock };
  checkMeetingSeed(args.from, options);
  // every seed of the range is checked before the first pair is drawn
  const seeds = Array.from({ length: args.count }, (_, i) => seedToHex(hexToSeed(args.from) + i));
  for (const s of seeds) checkMeetingSeed(s, options);
  const controls = args.control === 'all' ? Object.keys(CONTROLS) : [args.control];
  for (const seed of seeds) {
    const pair = meetingPair(seed, options);
    for (const control of controls) {
      for (const side of ['a', 'b']) {
        const { frames } = runFrames(pair[side], CONTROLS[control]);
        const digests = frames.map((s) => createHash('sha256').update(serialize(s, CONTROLS[control]), 'utf8').digest('hex'));
        process.stdout.write(JSON.stringify({ seed, side, control, frames: digests }) + '\n');
      }
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(process.argv.slice(2)); } catch (err) {
    console.error(err && err.message ? err.message : String(err));
    process.exitCode = 2;
  }
}
