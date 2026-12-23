// Protocol gate, part 0: make the freeze record of a protocol. It writes one file and NEVER COMMITS.
//
//   node tools/protocol/freeze.mjs <protocol id> --plan <plan.mjs> [--pin <file>]... [--print]
//       writes experiments/protocols/freezes/<id>.json (or prints it with --print). The person then commits
//       that file TOGETHER with every file it pins, and pushes. That commit is the freeze commit.
//   node tools/protocol/freeze.mjs <protocol id> --tool <file>... [--pin <file>]... [--print]
//       A TOOLS FREEZE, for a protocol that covers no law (kute-utility-v0.1): no plan and no statistic. Every
//       file named with --tool may read files; the data files it names are pinned by digest (verify.mjs, header).
//   node tools/protocol/freeze.mjs grant-train <protocol id>
//       after the freeze commit is pushed: writes the training grant of the protocol into
//       src/kernel/protocols/grants.js, naming the freeze commit. The person commits and pushes it.
//   node tools/protocol/freeze.mjs grant-held-out <protocol id>
//       ONLY for a tools freeze (a protocol with one pass and no training report): after the training grant is
//       committed alone and pushed, writes the held-out grant, naming that commit (HEAD). The person commits it
//       alone and pushes. For a protocol with a plan the held-out grant is written by spend.mjs open and by nothing else.
//
// WHAT A RECORD PINS, each with the digest of its text (line ends LF):
//   protocol   the protocol text the registry names
//   plan       the plan module: it exports `experiment` (src/kernel/experiment.js) and `statistics`
//   runner     tools/lab/runner.mjs
//   analysis   tools/lab/stats.mjs, gates.mjs, report.mjs
//   gate       tools/protocol/verify.mjs, guard.mjs, ledger.mjs, spend.mjs
//   pin        any file named with --pin (a fixture, a table, a feature file that nothing imports), and in a
//              tools freeze every data file a tool names
//   tool       tools freeze only: a file named with --tool. It takes the place of the plan; the runner and the
//              analysis tools are then pinned as what the gate tools import (role import), not by a role of their own
//   import     every file that one of the above imports, and so on: the laws, their features, the kernel
// NOT pinned, and listed in the record as `unpinned`: the two grant lists (grants.js, release.js). They are
// the only files that have to change between training and held-out; verify holds them to "no import".
// The record also lists the statistics the plan names; each must stand in the protocol text in backticks.
//
// REFUSED (closureOf and importsOf of verify.mjs, which verify repeats on every call):
//   play-import       the plan, the runner or the analysis reaches a file under src/play/
//   computed-import   a plan, or a file it reaches, holds import( with anything but one written path, require,
//                     createRequire, getBuiltinModule, eval or new Function
//   hidden-read       a plan, or a file it reaches, uses a `node:` module or import.meta: it could read a file
//                     the record does not pin. Data a plan needs goes into a module and is imported.
//   outside-import    a package, or a file that is not there
// LIMITS. Imports are found by reading the text with its comments taken out: a scan for the plain ways, not a
// sandbox. The eight fixed tools (runner, analysis, gate) read and write files by design and are pinned by role;
// the rule on computed imports and file reads is for every other file. The record pins the shared lists
// src/kernel/lawkit/catalog.js and src/kernel/protocols/index.js like any other import, so a law or protocol
// registered AFTER a freeze commit breaks that freeze (verify: pinned-changed) until its protocol is closed.

import { existsSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { digestFileText } from '../../src/kernel/digest.js';
import {
  ROOT, FREEZE_SCHEMA, UNPINNED, RUNNER, ANALYSIS, GATE, refuse, protocolOf, checkRecord, check, closureOf, freezePath, readRepo, dirtyFiles, isAncestor, runMain, isMain,
} from './verify.mjs';
import { withGrant } from './ledger.mjs';
import { protocolGrant } from '../../src/kernel/manifest2.js';

const GRANTS_FILE = 'src/kernel/protocols/grants.js';

/** A path as the record writes it: inside the repository, with "/". */
export function repoPath(file) {
  const rel = relative(ROOT, resolve(ROOT, file)).replace(/\\/g, '/');
  if (rel === '' || rel.startsWith('..') || /^[A-Za-z]:/.test(rel)) refuse('outside-repository', file + ' is not inside the repository');
  return rel;
}

/**
 * Build the freeze record of a protocol from the working tree. Writes nothing.
 * @param {string} id
 * @param {{plan?: string, tools?: string[], pins?: string[]}} o  plan for a protocol that covers a law; tools for one that covers none
 * @returns {Promise<{path: string, text: string, digest: string, record: Object}>}
 */
export async function freeze(id, o) {
  const proto = protocolOf(id);
  const tools = ((o && o.tools) || []).map(repoPath);
  const noLaw = proto.laws.length === 0;
  if (tools.length && !noLaw) refuse('tool-pin-with-law', id + ' covers a law: it is frozen with its plan (--plan), and no file of it is pinned as a tool that reads files');
  if (noLaw && o && typeof o.plan === 'string') refuse('plan-without-law', id + ' covers no law, so it has no plan and no statistic of a law; it is frozen with its tools (--tool)');
  if (noLaw && tools.length === 0) refuse('no-tool', id + ' covers no law: a freeze needs its tools, each named with --tool');
  if (!noLaw && (!o || typeof o.plan !== 'string')) refuse('no-plan', 'a freeze needs the plan module of the protocol (--plan)');
  const planFile = noLaw ? null : repoPath(o.plan);
  const roots = new Map();
  const add = (file, role) => { if (!roots.has(file)) roots.set(file, role); };
  add(proto.file, 'protocol');
  if (noLaw) {
    GATE.forEach((f) => add(f, 'gate'));   // first, so that a gate tool named again with --tool keeps its role and is refused below
    tools.forEach((f) => add(f, 'tool'));
  } else {
    add(planFile, 'plan');
    RUNNER.forEach((f) => add(f, 'runner'));
    ANALYSIS.forEach((f) => add(f, 'analysis'));
  }
  GATE.forEach((f) => add(f, 'gate'));
  (o.pins || []).forEach((f) => add(repoPath(f), 'pin'));
  const roles = closureOf(roots);   // verify.mjs builds the same set again and does not trust the record
  const pins = [...roles.keys()].filter((f) => UNPINNED.indexOf(f) < 0).sort()
    .map((file) => ({ file, role: roles.get(file), digest: digestFileText(readRepo(file)) }));
  const unpinned = UNPINNED.filter((f) => roles.has(f));

  const protocolText = readRepo(proto.file);
  if (digestFileText(protocolText) !== proto.digest) refuse('protocol-digest', proto.file + ' does not have the digest the registry holds for ' + id);
  if (noLaw) {
    for (const f of tools) if (roles.get(f) !== 'tool') refuse('tool-role', f + ' is named with --tool and already has the role ' + roles.get(f) + '; a fixed tool or the protocol text is not given again');
    const made = checkRecord({ schema: FREEZE_SCHEMA, protocol: id, protocolDigest: proto.digest, standing: proto.standing, pins, unpinned, statistics: [] }, id);
    const madeText = JSON.stringify(made, null, 2) + '\n';
    return { path: freezePath(id), text: madeText, digest: digestFileText(madeText), record: made };
  }
  const plan = await import(pathToFileURL(join(ROOT, planFile)).href);
  if (!plan.experiment || plan.experiment.protocolId !== id) refuse('plan-for-another-protocol', planFile + ' does not export an experiment of protocol ' + id);
  if (!Array.isArray(plan.statistics) || plan.statistics.length === 0) refuse('no-statistics', planFile + ' must export `statistics`: the list of {law, statistic} the protocol names');
  const statistics = plan.statistics.map((s) => ({ law: String(s && s.law), statistic: String(s && s.statistic) }));
  for (const s of statistics) {
    if (!proto.laws.some((l) => l.id === s.law)) refuse('statistic-not-in-text', 'statistic ' + s.statistic + ' is for law ' + s.law + ', which ' + id + ' does not cover');
    if (protocolText.indexOf('`' + s.statistic + '`') < 0) refuse('statistic-not-in-text', 'the protocol text does not name `' + s.statistic + '`');
  }
  const record = checkRecord({ schema: FREEZE_SCHEMA, protocol: id, protocolDigest: proto.digest, standing: proto.standing, pins, unpinned, statistics }, id);
  const text = JSON.stringify(record, null, 2) + '\n';
  return { path: freezePath(id), text, digest: digestFileText(text), record };
}

/** freeze, then write the record. Refuses to replace a record that exists ('freeze-exists'): a record is made once. */
export async function writeFreeze(id, o) {
  const made = await freeze(id, o);
  if (existsSync(join(ROOT, made.path))) refuse('freeze-exists', made.path + ' exists; a freeze record is made once and never rewritten');
  writeFileSync(join(ROOT, made.path), made.text, 'utf8');
  return made;
}

/**
 * Write the training grant of a protocol into grants.js. Needs a verified freeze and a clean tree; the grant
 * names the freeze commit. Never commits.
 * @returns {{file: string, grant: Object}}
 */
export function grantTrain(id) {
  const v = check(id);
  const dirty = dirtyFiles();
  if (dirty.length) refuse('dirty-tree', 'the working tree is not clean (' + dirty[0] + '); a grant is written on a clean tree');
  if (protocolGrant(id, 'train') !== null) refuse('already-released', id + ' already has its training grant');
  const grant = { protocol: id, protocolDigest: v.protocolDigest, split: 'train', commit: v.freezeCommit };
  writeFileSync(join(ROOT, GRANTS_FILE), withGrant(readRepo(GRANTS_FILE), grant), 'utf8');
  return { file: GRANTS_FILE, grant };
}

/**
 * Write the held-out grant of a protocol that was frozen with its tools (a tools freeze: no plan, one pass, no
 * training report to wait for). Needs a verified freeze, a clean tree, the training grant naming the freeze
 * commit, and HEAD on the remote branch (so the training grant is committed and pushed). The grant names HEAD.
 * Never commits. A protocol with a plan is refused ('held-out-by-spend'): spend.mjs open writes its grant.
 * @returns {{file: string, grant: Object}}
 */
export function grantHeldOut(id) {
  const v = check(id);
  if (!v.record.pins.some((p) => p.role === 'tool')) refuse('held-out-by-spend', id + ' has a plan: its held-out grant is written by tools/protocol/spend.mjs open, after its training report, and by nothing else');
  const dirty = dirtyFiles();
  if (dirty.length) refuse('dirty-tree', 'the working tree is not clean (' + dirty[0] + '); a grant is written on a clean tree');
  const train = protocolGrant(id, 'train');
  if (train === null) refuse('no-training-grant', id + ' has no training grant in ' + GRANTS_FILE + ' (node tools/protocol/freeze.mjs grant-train ' + id + '); it comes first, in a commit of its own');
  if (train.commit !== v.freezeCommit) refuse('grant-wrong-commit', 'the training grant of ' + id + ' names commit ' + train.commit.slice(0, 12) + ', not the freeze commit');
  if (protocolGrant(id, 'held-out') !== null) refuse('already-released', id + ' already has its held-out grant');
  if (!isAncestor(v.head, v.upstream)) refuse('grant-not-pushed', 'HEAD is not on ' + v.upstream + ': the training grant is pushed before the held-out grant is written');
  const grant = { protocol: id, protocolDigest: v.protocolDigest, split: 'held-out', commit: v.head };
  writeFileSync(join(ROOT, GRANTS_FILE), withGrant(readRepo(GRANTS_FILE), grant), 'utf8');
  return { file: GRANTS_FILE, grant };
}

/** Command line of this file; also what `scm protocol freeze` calls. */
export async function main(argv, out) {
  const say = out || ((line) => console.log(line));
  if (argv[0] === 'grant-train' && argv.length === 2) {
    const g = grantTrain(argv[1]);
    say('training grant of ' + argv[1] + ' written to ' + g.file + ' (commit ' + g.grant.commit + ').\nNothing was committed. Commit that file alone, and push.');
    return 0;
  }
  // Only from this file's own command line: scm hands its printer as the second argument, and scm writes no grant.
  if (argv[0] === 'grant-held-out' && argv.length === 2 && out === undefined) {
    const g = grantHeldOut(argv[1]);
    say('held-out grant of ' + argv[1] + ' written to ' + g.file + ' (commit ' + g.grant.commit + ').\nNothing was committed. Commit that file alone, and push.');
    return 0;
  }
  const pins = [];
  const tools = [];
  let plan = null;
  let print = false;
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--plan' && i + 1 < argv.length) plan = argv[++i];
    else if (argv[i] === '--pin' && i + 1 < argv.length) pins.push(argv[++i]);
    else if (argv[i] === '--tool' && i + 1 < argv.length) tools.push(argv[++i]);
    else if (argv[i] === '--print') print = true;
    else rest.push(argv[i]);
  }
  if (rest.length !== 1 || rest[0].startsWith('-') || (plan === null && tools.length === 0)) {
    console.error('usage: node tools/protocol/freeze.mjs <protocol id> --plan <plan.mjs> [--pin <file>]... [--print]\n       node tools/protocol/freeze.mjs <protocol id> --tool <file>... [--pin <file>]... [--print]     (a protocol that covers no law)\n       node tools/protocol/freeze.mjs grant-train <protocol id>\n       node tools/protocol/freeze.mjs grant-held-out <protocol id>     (after a tools freeze only)');
    return 3;
  }
  const given = plan === null ? { tools, pins } : { plan, tools, pins };
  if (print) {
    const made = await freeze(rest[0], given);
    say(made.text.replace(/\n$/, ''));
    return 0;
  }
  const made = await writeFreeze(rest[0], given);
  say('freeze record written: ' + made.path + '\n  freeze digest ' + made.digest + '\n  pinned files  ' + made.record.pins.length + '\nNothing was committed. Commit this file together with every file it pins, and push.');
  return 0;
}

if (isMain(import.meta.url)) runMain(main);
