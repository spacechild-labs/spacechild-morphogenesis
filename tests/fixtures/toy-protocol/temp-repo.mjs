// A throwaway git repository under the system temp folder, for the tests of the protocol gate.
// Nothing here touches the working repository: it is only read, to copy the source tree.
//
// The copy holds src/, the protocol and lab tools, the command line with the `protocol` command, and this
// folder. In the copy (and only there) the toy law is added to the catalog and the toy protocol to the
// protocol registry, by one line each. A bare repository beside it stands in for the remote; no network is used.

import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SOURCE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const HERE = 'tests/fixtures/toy-protocol';
export const TOY = 'toy-ring3-v0.1';
export const PLAN = HERE + '/plan.mjs';

/** Put one more name at the end of the frozen list `<head>Object.freeze([ ... ]);` of a file, and its import before the list. */
function register(file, head, name, importLine) {
  const text = readFileSync(file, 'utf8');
  const at = text.indexOf(head + 'Object.freeze([');
  const end = at < 0 ? -1 : text.indexOf(']);', at);
  if (end < 0) throw new Error('temp-repo: ' + file + ' no longer holds the list ' + head + 'Object.freeze([...]);');
  const inside = text.slice(at + head.length + 'Object.freeze(['.length, end).trim().replace(/,$/, '');
  writeFileSync(file, text.slice(0, at) + importLine + '\n' + head + 'Object.freeze([' + (inside ? inside + ', ' : '') + name + text.slice(end), 'utf8');
}

let scratch = 0;

function handle(base) {
  const dir = join(base, 'work');
  const env = Object.assign({}, process.env, { GIT_CONFIG_GLOBAL: join(base, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' });
  const repo = {
    base, dir, env,
    /** Run git in the work tree; returns what it printed. Throws when git fails. */
    git(...args) {
      return execFileSync('git', args, { cwd: dir, env, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    },
    /** Run a node script of the copy; never throws. */
    node(script, ...args) {
      const r = spawnSync(process.execPath, [join(dir, script), ...args], { cwd: dir, env, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
      return { status: r.status, stdout: String(r.stdout), stderr: String(r.stderr), text: String(r.stdout) + String(r.stderr) };
    },
    /** As node, but the test fails with the tool's own words when the exit code is not 0. */
    ok(script, ...args) {
      const r = repo.node(script, ...args);
      if (r.status !== 0) throw new Error(script + ' ' + args.join(' ') + ' ended with ' + r.status + ':\n' + r.text);
      return r;
    },
    /**
     * Run a few lines of JavaScript against the copy. The file is written beside the work tree, not in it, so
     * the tree stays clean; REPO in the code is the address of the work tree, for imports.
     */
    run(code) {
      const file = join(base, 'scratch-' + (scratch += 1) + '.mjs');
      writeFileSync(file, code.replace(/REPO/g, pathToFileURL(dir).href), 'utf8');
      const r = spawnSync(process.execPath, [file], { cwd: dir, env, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
      return { status: r.status, stdout: String(r.stdout), stderr: String(r.stderr), text: String(r.stdout) + String(r.stderr) };
    },
    read(rel) { return existsSync(join(dir, rel)) ? readFileSync(join(dir, rel), 'utf8') : null; },
    write(rel, text) { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text, 'utf8'); },
    /** Stage everything and commit; push unless told not to. Returns the commit id. */
    commit(message, o) {
      repo.git('add', '-A');
      repo.git('commit', '-q', '-m', message);
      if (!o || o.push !== false) repo.git('push', '-q', 'origin', 'main');
      return repo.git('rev-parse', 'HEAD');
    },
    /**
     * Put the work tree, the branch main and the remote back to a commit made earlier, and drop every other
     * branch. Cheaper than a copy. Commits made since are left unreachable, so no check can see them.
     */
    reset(commit) {
      repo.git('checkout', '-q', '-f', 'main');
      repo.git('reset', '-q', '--hard', commit);
      repo.git('clean', '-q', '-fdx');
      for (const ref of repo.git('for-each-ref', '--format=%(refname)').split('\n')) {
        if (ref && ref !== 'refs/heads/main' && ref !== 'refs/remotes/origin/main') repo.git('update-ref', '-d', ref);
      }
      repo.git('push', '-q', '-f', '-u', 'origin', 'main');
      return repo;
    },
    /** An independent copy of this repository and its remote, as they are now. */
    copy() {
      const next = mkdtempSync(join(tmpdir(), 'scm-gate-'));
      cpSync(base, next, { recursive: true });
      const twin = handle(next);
      twin.git('remote', 'set-url', 'origin', join(next, 'remote.git'));
      return twin;
    },
    remove() { rmSync(base, { recursive: true, force: true }); },
  };
  return repo;
}

/** A fresh repository: the source tree with the toy law and protocol registered, one commit, pushed. */
export function makeRepo() {
  const base = mkdtempSync(join(tmpdir(), 'scm-gate-'));
  const repo = handle(base);
  mkdirSync(repo.dir);
  writeFileSync(join(base, 'gitconfig'), '', 'utf8');
  for (const rel of ['package.json', 'src', 'tools/protocol', 'tools/lab', 'scripts/scm.mjs', 'scripts/commands/_shared.mjs', 'scripts/commands/protocol.mjs', HERE]) {
    cpSync(join(SOURCE, rel), join(repo.dir, rel), { recursive: true });
  }
  for (const rel of ['experiments/protocols/freezes/.gitkeep', 'experiments/ledger/.gitkeep']) repo.write(rel, '');
  register(join(repo.dir, 'src/kernel/lawkit/catalog.js'), 'const ADDED = ', 'TOY_LAW', "import { TOY_LAW } from '../../../" + HERE + "/law.js';");
  register(join(repo.dir, 'src/kernel/protocols/index.js'), 'export const PROTOCOLS = ', 'TOY_PROTOCOL', "import { TOY_PROTOCOL } from '../../../" + HERE + "/protocol.js';");
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', join(base, 'remote.git')], { env: repo.env, windowsHide: true });
  repo.git('init', '-q', '-b', 'main');
  repo.git('config', 'user.name', 'gate test');
  repo.git('config', 'user.email', 'gate' + '@' + 'test.invalid');
  repo.git('config', 'core.autocrlf', 'false');
  repo.git('config', 'commit.gpgsign', 'false');
  repo.git('remote', 'add', 'origin', join(base, 'remote.git'));
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'the source tree, with the toy law and the toy protocol registered');
  repo.git('push', '-q', '-u', 'origin', 'main');
  return repo;
}

/** Make the freeze record of the toy protocol, commit it and push: the freeze commit. Returns its id. */
export function freezeToy(repo) {
  repo.ok('tools/protocol/freeze.mjs', TOY, '--plan', PLAN);
  return repo.commit('freeze ' + TOY);
}

/** Training grant, training pass and training report, each committed and pushed. */
export function trainToy(repo) {
  repo.ok('tools/protocol/freeze.mjs', 'grant-train', TOY);
  repo.commit('training grant of ' + TOY);
  repo.ok('tools/lab/runner.mjs', PLAN, '--split', 'train');
  repo.ok('tools/lab/report.mjs', PLAN, '--split', 'train');
  return repo.commit('training data and report of ' + TOY);
}

/** Open the held-out spend, commit the intent and the release, push. */
export function openToy(repo) {
  repo.ok('tools/protocol/spend.mjs', 'open', TOY);
  return repo.commit('intent and held-out release of ' + TOY);
}

/** The name of the refusal a tool printed ("refused: <name>: ..."), or null. */
export function refusalIn(r) {
  const m = /^refused: ([A-Za-z_-]+):/m.exec(r.stderr);
  return m ? m[1] : null;
}

/**
 * Why a value does not fit a schema of spec/ (the keywords those files use), or null when it fits.
 * Small on purpose: type, const, enum, pattern, lengths, bounds, required, properties, items.
 */
export function misfit(schema, value, where) {
  const at = where || 'value';
  const kind = value === null ? 'null' : Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value;
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.includes(kind) && !(kind === 'integer' && types.includes('number'))) return at + ' is ' + kind + ', not ' + types.join(' or ');
  }
  if (schema.const !== undefined && value !== schema.const) return at + ' is not ' + schema.const;
  if (schema.enum && !schema.enum.includes(value)) return at + ' is not one of ' + schema.enum.join(', ');
  if (typeof value === 'string') {
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) return at + ' does not match ' + schema.pattern;
    if (schema.maxLength !== undefined && value.length > schema.maxLength) return at + ' is too long';
    if (schema.minLength !== undefined && value.length < schema.minLength) return at + ' is too short';
  }
  if (typeof value === 'number' && schema.minimum !== undefined && value < schema.minimum) return at + ' is below ' + schema.minimum;
  if (kind === 'array') {
    if (schema.minItems !== undefined && value.length < schema.minItems) return at + ' has too few items';
    if (schema.maxItems !== undefined && value.length > schema.maxItems) return at + ' has too many items';
    for (let i = 0; schema.items && i < value.length; i++) {
      const m = misfit(schema.items, value[i], at + '[' + i + ']');
      if (m) return m;
    }
  }
  if (kind === 'object') {
    for (const k of schema.required || []) if (!(k in value)) return at + ' lacks ' + k;
    for (const k of Object.keys(value)) {
      const p = schema.properties && schema.properties[k];
      if (!p) { if (schema.additionalProperties === false) return at + ' holds the unknown field ' + k; continue; }
      const m = misfit(p, value[k], at + '.' + k);
      if (m) return m;
    }
  }
  return null;
}
