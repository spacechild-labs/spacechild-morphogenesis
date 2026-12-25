// Every run of a folder made by e32-measure.mjs or e33-measure.mjs, made again by the second program and compared by digest.
//   node tools/lab/e32-verify.mjs DIR [processes, 4 unless given] [e32 or e33, e32 unless given]
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = process.argv[2];
const parts = Number(process.argv[3] || 4);
const version = process.argv[4] || 'e32';
if (version !== 'e32' && version !== 'e33') throw new Error('the version is e32 or e33');
const lines = (name) => readFileSync(join(dir, name), 'utf8').split('\n').filter(Boolean);
const runs = lines('runs.jsonl');
const mine = lines('digests.txt');
if (!runs.length || runs.length !== mine.length) throw new Error('runs.jsonl and digests.txt do not have the same number of lines');
const python = process.platform === 'win32' ? 'python' : 'python3';
const script = fileURLToPath(new URL('../oracle/' + version + '_ref.py', import.meta.url));

const part = (k) => new Promise((done, fail) => {
  const p = spawn(python, ['-B', '-X', 'utf8', script], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  const out = [];
  p.stdout.on('data', (d) => out.push(d));
  p.on('error', fail);
  p.on('close', (code) => (code === 0 ? done(Buffer.concat(out).toString('utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l))) : fail(new Error('the second program ended with ' + code))));
  p.stdin.end(runs.filter((_, i) => i % parts === k).join('\n') + '\n');
});
const theirs = new Map((await Promise.all(Array.from({ length: parts }, (_, k) => part(k)))).flat().map((r) => [r.id, r.sha256]));
const unlike = runs.filter((l, i) => theirs.get(JSON.parse(l).id) !== mine[i]).length;
const frames = runs.reduce((n, l) => n + JSON.parse(l).ticks + 1, 0);
console.log(JSON.stringify({ runs: runs.length, frames, compared: theirs.size, unlike }));
process.exitCode = unlike === 0 && theirs.size === runs.length ? 0 : 1;
