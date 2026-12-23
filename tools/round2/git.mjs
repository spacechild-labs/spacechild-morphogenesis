// What the round-two tools need around a run and nothing else: a refusal with a name, the git questions of
// protocol e1-e2-v0.2 (sections 1 and 14), reading a file of the repository, and the way a tool ends.
//
// These lines were taken over from tools/protocol/verify.mjs so that the round-two tools import no file that
// another protocol or another law can change (rule P-e: a pinned file keeps its bytes from the first round-two
// run to the last held-out line). This file imports node modules only. It reads; it never writes, commits,
// fetches or pushes, and it does not contact a remote: `upstream` and `unpushed` read the remote branch as
// this clone last saw it.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** The repository this file is in. */
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** A refusal with a name. Tools print the name; tests ask for it. */
export class Refusal extends Error {
  constructor(name, message) {
    super(name + ': ' + message);
    this.refusal = name;
  }
}
export function refuse(name, message) {
  throw new Refusal(name, message);
}

/** The text of a file of the working tree, or null. */
export function readRepo(file) {
  const p = join(ROOT, file);
  return existsSync(p) && statSync(p).isFile() ? readFileSync(p, 'utf8') : null;
}

/**
 * The git questions, asked of the repository in `root`. A test hands in a throwaway repository; the tools use GIT.
 * @param {string} root a folder inside a git work tree
 * @returns {{head, dirtyFiles, isAncestor, gitBlob, parents, filesAt, upstream, unpushed}}
 */
export function gitAt(root) {
  const opt = { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: Object.assign({}, process.env, { GIT_TERMINAL_PROMPT: '0' }) };
  const git = (args) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], opt);
  const ok = (args) => { try { git(args); return true; } catch (err) { return false; } };
  const lines = (text) => text.split('\n').filter(Boolean);
  return Object.freeze({
    /** The full id of the commit the work tree is at, or null. */
    head() { try { return git(['rev-parse', 'HEAD']).trim(); } catch (err) { return null; } },
    /**
     * What makes the tree not clean: [] for a clean tree. What `git status` lists, untracked files included; an
     * ignored file under src/, tools/ or experiments/; and a tracked file marked skip-worktree or
     * assume-unchanged, whose edits status does not show.
     */
    dirtyFiles() {
      const out = lines(git(['status', '--porcelain', '--untracked-files=all', '--ignored']))
        .filter((l) => !l.startsWith('!! ') || /^(src|tools|experiments)\//.test(l.slice(3)))
        .map((l) => l.slice(3));
      const hidden = lines(git(['ls-files', '-v'])).filter((l) => /^[a-zS] /.test(l)).map((l) => l.slice(2) + ' (hidden from git status by skip-worktree or assume-unchanged)');
      return [...out, ...hidden];
    },
    isAncestor: (a, b) => ok(['merge-base', '--is-ancestor', String(a), String(b)]),
    /** The text of a file in a commit, or null when the commit does not hold it. */
    gitBlob(commit, file) { try { return git(['show', commit + ':' + file]); } catch (err) { return null; } },
    /** The full ids of the parents of a commit: [] for a commit with none, null when git cannot say. */
    parents(commit) {
      try { return git(['rev-list', '--parents', '-n', '1', String(commit)]).trim().split(/\s+/).slice(1); } catch (err) { return null; }
    },
    /** The paths of every file a commit holds under a folder: [] when it holds none, null when git cannot say. */
    filesAt(commit, folder) {
      try { return lines(git(['ls-tree', '-r', '--name-only', String(commit), '--', folder])); } catch (err) { return null; }
    },
    /** The remote branch of the current branch, as 'origin/main', or null when the branch has none. */
    upstream() {
      try { return git(['rev-parse', '--symbolic-full-name', '@{u}']).trim().replace(/^refs\/remotes\//, '') || null; } catch (err) { return null; }
    },
    /**
     * Which of `files` differ between the commit the work tree is at and the last commit it shares with the
     * remote branch `up`: [] when every one of them, as it is here, is in a commit that is on the remote
     * branch. Null when the two share no commit, or git cannot say.
     */
    unpushed(up, files) {
      try {
        const base = git(['merge-base', 'HEAD', up]).trim();
        return lines(git(['diff', '--name-only', base, 'HEAD', '--', ...files]));
      } catch (err) {
        return null;
      }
    },
  });
}

/** The git questions, asked of this repository. */
export const GIT = gitAt(ROOT);

/** Run a main function, print a refusal by name, set the exit code (2 for a refusal). */
export async function runMain(main) {
  try {
    process.exitCode = (await main(process.argv.slice(2))) || 0;
  } catch (err) {
    if (!(err instanceof Refusal) && !(err && typeof err.code === 'string' && /^E_/.test(err.code))) throw err;
    console.error('refused: ' + err.message);
    process.exitCode = 2;
  }
}
export const isMain = (metaUrl) => Boolean(process.argv[1]) && metaUrl === pathToFileURL(resolve(process.argv[1])).href;
