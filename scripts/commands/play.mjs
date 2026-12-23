// scm play: the play space. Looking around, with no question written down first. Nothing here is evidence:
// every line this command prints or writes carries "seen in play, not tested". docs/PLAY.md.
//
//   scm play list
//   scm play run <law> --seed ee...... [--ticks n] [--params <json>] [--out <dir>]
//   scm play witness <law> --seed ee...... [--ticks n] [--params <json>] [--tick t] --out <file.svg>
//   scm play note "<text>" --law <law> --seed ee...... [--ticks n] [--params <json>]
//   scm play notebook [--verify]
//
// `note` runs the law and writes one line into experiments/play/notebook.jsonl (--notebook <file> names
// another file; a file that is there and is not a notebook is refused, not appended to). Inside the
// repository play writes nothing but in experiments/play/; outside it, anywhere.
// The command gives the dispatcher no usage line: the usage text of `scm` is held byte for byte by
// tests/refusal-golden.test.mjs. `scm play` alone prints the lines above.

import { existsSync, readFileSync } from 'node:fs';
import { join, relative, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PLAY_STANDING, PLAY_LABEL } from '../../src/play/seeds.js';
import { PLAY_LAWS, playName } from '../../src/play/catalog.js';
import { playRun, playWitness, playExport } from '../../src/play/play.js';
import { entryOf, addEntry, listEntries, replayEntry } from '../../src/play/notebook.js';
import { EXIT, UsageError, parseArgs, reject, writeFile, pretty } from './_shared.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const EXPERIMENTS = join(ROOT, 'experiments');
const NOTEBOOK = join(EXPERIMENTS, 'play', 'notebook.jsonl');
const HEAD = PLAY_STANDING + ': ' + PLAY_LABEL;
const USAGE = [
  'usage:',
  '  scm play list',
  '  scm play run <law> --seed ee...... [--ticks n] [--params <json>] [--out <dir>]',
  '  scm play witness <law> --seed ee...... [--ticks n] [--params <json>] [--tick t] --out <file.svg>',
  '  scm play note "<text>" --law <law> --seed ee...... [--ticks n] [--params <json>]',
  '  scm play notebook [--verify]',
].join('\n');

class PlayUsage extends Error {}

function inside(dir, path) {
  const rel = relative(dir, resolve(path));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/**
 * Inside the repository play writes in experiments/play/ and nowhere else: not a report, not a protocol, not a
 * manifest, not a source file, not a golden file. A path outside the repository is the caller's own business.
 */
function playPath(path) {
  if (inside(ROOT, path) && !inside(join(EXPERIMENTS, 'play'), path)) {
    reject('E_PARAM', 'inside the repository play writes nothing but in experiments/play/: ' + path);
  }
  return path;
}

function whole(text, name) {
  if (text === undefined) return undefined;
  if (!/^\d{1,6}$/.test(text)) throw new PlayUsage('--' + name + ' is a whole number');
  return Number(text);
}

function askOf(law, opts) {
  if (!law || !opts.seed) throw new PlayUsage('name a play law and --seed ee......');
  let params;
  if (opts.params !== undefined) {
    try { params = JSON.parse(opts.params); } catch (err) { throw new PlayUsage('--params is JSON, for example {"sites":16}'); }
  }
  return { law, seed: opts.seed, ticks: whole(opts.ticks, 'ticks'), params };
}

function show(out, run) {
  out('  law        ' + run.law);
  out('  params     ' + JSON.stringify(run.params));
  out('  seed       ' + run.seed);
  out('  ticks      ' + run.ticks);
  out('  runDigest  ' + run.runDigest);
}

function play(argv, io) {
  const out = io.out;
  const sub = argv[0];
  try {
    const { positional, opts } = parseArgs(argv.slice(1), ['seed', 'ticks', 'params', 'out', 'tick', 'law', 'notebook'], ['verify']);
    const book = playPath(opts.notebook || NOTEBOOK);
    if (sub === 'list' && positional.length === 0) {
      out(HEAD);
      for (const law of PLAY_LAWS) {
        out('  ' + playName(law) + '  (' + law.id + ' ' + law.version + ')  ' + law.title);
        out('      ' + law.summary);
        out('      parameters: ' + law.paramSpec.map((p) => p.key + ' ' + p.min + '..' + p.max + ' (' + p.default + ')').join(', '));
      }
      return EXIT.OK;
    }
    if (sub === 'run' && positional.length === 1) {
      if (opts.out) playPath(opts.out);
      const run = playRun(askOf(positional[0], opts));
      out(HEAD);
      show(out, run);
      const last = run.result.trace[run.result.trace.length - 1];
      out('  last state ' + (last.state ? last.state.cells.join(' ') : 'none'));
      if (opts.out) {
        const files = playExport(run).files;
        for (const name of Object.keys(files)) writeFile(join(opts.out, name), files[name]);
        out('  written to ' + opts.out + ' (play.json says what the folder is)');
      }
      return EXIT.OK;
    }
    if (sub === 'witness' && positional.length === 1) {
      if (!opts.out) throw new PlayUsage('witness needs --out <file.svg>');
      playPath(opts.out);
      const run = playRun(askOf(positional[0], opts));
      const w = playWitness(run, whole(opts.tick, 'tick'));
      writeFile(opts.out, w.svg);
      writeFile(opts.out + '.meta.json', pretty(w.meta));
      out(HEAD);
      show(out, run);
      out('  witness of tick ' + w.meta.tick + ' written to ' + opts.out);
      return EXIT.OK;
    }
    if (sub === 'note' && positional.length === 1) {
      const entry = entryOf(playRun(askOf(opts.law, opts)), positional[0]);
      const before = existsSync(book) ? readFileSync(book, 'utf8') : '';
      listEntries(before); // a file that is not a notebook is refused (E_MANIFEST) before a line is added
      writeFile(book, addEntry(before, entry));
      out(HEAD);
      out('  noted in ' + book);
      out('  ' + JSON.stringify(entry));
      return EXIT.OK;
    }
    if (sub === 'notebook' && positional.length === 0) {
      const entries = existsSync(book) ? listEntries(readFileSync(book, 'utf8')) : [];
      out(HEAD);
      let wrong = 0;
      entries.forEach((e, i) => {
        let mark = '';
        if (opts.verify) {
          const again = replayEntry(e);
          mark = again.ok ? '  [runs again to the same digest]' : '  [MISMATCH: now ' + again.runDigest + ']';
          if (!again.ok) wrong += 1;
        }
        out('  ' + (i + 1) + '. ' + e.law + ' ' + JSON.stringify(e.params) + ' seed ' + e.seed + ' ticks ' + e.ticks + mark);
        out('     ' + e.note);
        out('     ' + e.runDigest);
      });
      out('  ' + entries.length + ' entr' + (entries.length === 1 ? 'y' : 'ies') + '. None of them is a result; none may be cited.');
      return wrong ? EXIT.MISMATCH : EXIT.OK;
    }
    throw new PlayUsage(sub ? 'unknown or incomplete: play ' + sub : 'play what?');
  } catch (e) {
    // A wrong option throws the dispatcher's UsageError; both kinds get the play usage, not the usage of scm.
    if (!(e instanceof PlayUsage) && !(e instanceof UsageError)) throw e;
    io.err('scm play: ' + e.message);
    io.err(USAGE);
    return EXIT.USAGE;
  }
}

export const command = Object.freeze({
  name: 'play',
  order: 90,
  usage: [], // see the header: the usage text of scm is pinned
  run: play,
});
