// The memory adapter, part 2: an EXPERIMENT store of the Holographic Resonance Medium. Contract: docs/HRM.md.
// It writes research descriptors into a store it made itself, in a folder of its own, with the network cut off.
// It has no way into a living memory: a store it did not make is refused, and so is any folder named .kannaka.
//
//   node tools/hrm/store.mjs load     --store <new folder> --bin <kannaka> --model <encoder weights> --in <descriptors.jsonl>
//   node tools/hrm/store.mjs withdraw --store <folder>     --bin <kannaka> --model <encoder weights>

import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, isAbsolute, resolve, sep } from 'node:path';
import { canonicalJson } from '../../src/kernel/digest.js';
import { DescriptorError, ROOT, checkAll, isMain } from './descriptors.mjs';

const MARK = 'SCM-EXPERIMENT-STORE.json';
const LEDGER = 'written.jsonl';
const refuse = (code, message) => { throw new DescriptorError(code, message); };

/** The real place of a path that may not exist yet. */
function realPlace(path) {
  const full = resolve(path);
  if (existsSync(full)) return realpathSync(full);
  const up = dirname(full);
  return up === full ? full : join(realPlace(up), full.slice(up.length + (up.endsWith(sep) ? 0 : 1)));
}

/** A folder this adapter may write: never a living memory, never inside this repository, and its own. */
export function checkStore(path, { fresh }) {
  if (typeof path !== 'string' || path === '') refuse('E_HRM_STORE', '--store is needed');
  for (const p of [resolve(path), realPlace(path)]) {
    if (p.split(/[\\/]/).some((part) => /^\.kannaka/i.test(part))) refuse('E_HRM_LIVE_STORE', 'a living memory is never written by this adapter');
    const r = relative(ROOT, p);
    if (r === '' || (!r.startsWith('..') && !isAbsolute(r))) refuse('E_HRM_STORE', 'the store does not go into this repository');
  }
  if (existsSync(path) && lstatSync(path).isSymbolicLink()) refuse('E_HRM_STORE', 'the store is a link');
  const files = existsSync(path) ? readdirSync(path) : [];
  if (fresh && files.length) refuse('E_HRM_STORE', 'the folder is not empty');
  if (!fresh && !files.includes(MARK)) refuse('E_HRM_LIVE_STORE', 'this adapter did not make that store');
  return realPlace(path);
}

/** Only what is named here reaches the program: no setting, home folder or key of the person who runs it. */
export function isolatedEnv(store, model) {
  return {
    PATH: '/usr/bin:/bin', HOME: join(store, 'home'), KANNAKA_DATA_DIR: join(store, 'data'),
    KANNAKA_NATS_URL: 'nats://127.0.0.1:1', KANNAKA_EVENTS_REMEMBER: 'off', KANNAKA_EVENTS_MEMORY_NEW: 'off',
    KANNAKA_ENCODER_MODEL_PATH: resolve(model),
  };
}

/** One call of the program in a network namespace of its own, which has no way out. */
export function kannaka({ store, bin, model }, args, run = spawnSync) {
  const r = run('unshare', ['-rn', resolve(bin), ...args], { env: isolatedEnv(store, model), encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.error || r.status !== 0) refuse('E_HRM_PROGRAM', args[0] + ' failed: ' + String((r.error && r.error.message) || r.stderr).trim().split('\n').pop());
  return r.stdout;
}

export function checkIsolation(platform = process.platform, run = spawnSync) {
  if (platform !== 'linux') refuse('E_HRM_NOT_ISOLATED', 'the network can be cut off on Linux only; nothing was written');
  const r = run('unshare', ['-rn', 'cat', '/proc/net/route'], { encoding: 'utf8' });
  if (r.error || r.status !== 0 || r.stdout.trim().split('\n').length !== 1) refuse('E_HRM_NOT_ISOLATED', 'the network could not be cut off; nothing was written');
}

export function openStore(opts) {
  checkIsolation();
  const store = checkStore(opts.store, { fresh: true });
  for (const d of ['home', 'data']) mkdirSync(join(store, d), { recursive: true });
  writeFileSync(join(store, MARK), canonicalJson({ schema: 'scm/hrm-experiment-store/0.1', note: 'an experiment store: made-up and research text only' }) + '\n');
  return { ...opts, store };
}

export function remember(s, text) {
  const id = kannaka(s, ['remember', text, '--importance', '0.5', '--category', 'knowledge']).trim();
  if (!/^[0-9a-f-]{36}$/.test(id)) refuse('E_HRM_PROGRAM', 'no id came back');
  return id;
}

/** Answers for many questions at once: for each, the rows of the store in the order the memory gives them. */
export function recall(s, questions, topK) {
  const q = join(s.store, 'questions.ndjson');
  writeFileSync(q, questions.map((query) => JSON.stringify({ query, top_k: topK }) + '\n').join(''));
  const rows = kannaka(s, ['recall', '--batch', q]).trim().split('\n').map((l) => JSON.parse(l));
  if (rows.length !== questions.length) refuse('E_HRM_PROGRAM', 'an answer is missing');
  return rows;
}

export function load(opts, descriptors) {
  checkAll(descriptors);
  const s = openStore(opts);
  const written = descriptors.map((d) => ({ id: d.id, memory: remember(s, d.text) }));
  writeFileSync(join(s.store, LEDGER), written.map((w) => canonicalJson(w) + '\n').join(''));
  return { s, written };
}

/** Takes every descriptor out again and shows that none can be recalled. */
export function withdraw(opts) {
  checkIsolation();
  const s = { ...opts, store: checkStore(opts.store, { fresh: false }) };
  const written = readFileSync(join(s.store, LEDGER), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  for (const w of written) kannaka(s, ['forget', w.memory]);
  const left = recall(s, ['SpaceChild Morphogenesis', 'seven lines'], 50).flat().filter((r) => written.some((w) => w.memory === r.id));
  if (left.length) refuse('E_HRM_PROGRAM', left.length + ' descriptor(s) can still be recalled');
  writeFileSync(join(s.store, LEDGER), '');
  return written.length;
}

if (isMain(import.meta.url)) {
  const [, , verb, ...rest] = process.argv;
  const o = {};
  for (let i = 0; i < rest.length; i += 2) o[rest[i].replace(/^--/, '')] = rest[i + 1];
  try {
    if (verb === 'load' && o.store && o.bin && o.model && o.in) {
      const list = readFileSync(o.in, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
      console.log('wrote ' + load(o, list).written.length + ' descriptors into the experiment store');
    } else if (verb === 'withdraw' && o.store && o.bin && o.model) console.log('withdrew ' + withdraw(o) + ' descriptors; none can be recalled');
    else { console.error('usage: store.mjs load|withdraw --store <folder> --bin <kannaka> --model <weights> [--in <descriptors.jsonl>]'); process.exitCode = 3; }
  } catch (e) {
    if (!(e instanceof DescriptorError)) throw e;
    console.error(e.message);
    process.exitCode = 2;
  }
}
