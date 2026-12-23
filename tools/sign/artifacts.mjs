// Signatures, part 2: ARTIFACTS.json, the list of files a release holds. Contract: docs/SIGNING.md.
//
//   node tools/sign/artifacts.mjs <file or folder>... --out <ARTIFACTS.json> [--root <dir>]
//
// The manifest (spec/artifact-manifest.schema.json), written as canonical JSON and one line feed:
//   {schema, roots, files: [{path, digest} or {path, digest, standing}], chains: [{path, lines, head}]}
//   roots   the files and folders that were asked for, sorted; a folder means every file under it
//   files   every such file with the digest of its bytes, sorted by path. Left out: the manifest itself and
//           its own <manifest>.sig, and nothing else: another *.sig or another ARTIFACTS.json in a listed
//           folder is listed like any file, so one added later is refused as unlisted. A file under
//           experiments/reports/ carries the standing of its protocol, so a dry run is named as one wherever
//           the list is read.
//   chains  the registry log and every held-out ledger of the root, when they exist: the number of lines and
//           the digest of the last one. They may grow after a release; they may not be rewritten: verify asks
//           that line number `lines` of the file as it is now still has the digest `head`.
// The same files give the same bytes: the manifest holds no time and no machine fact.
// A run folder (a folder with result.json and manifest.json) whose run did not end "complete" is refused.
// Paths are relative to the root, with "/", and never leave it. Refusals: the codes of ./verify.mjs.

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { canonicalJson, digestText } from '../../src/kernel/digest.js';
import { PROTOCOLS } from '../../src/kernel/protocols/index.js';
import { parseLog } from '../../src/registry/log.js';
import { parseLedger } from '../protocol/ledger.mjs';
import { ROOT, SIGN_CODE, refuse, digestBytes, inside, signatureOf, isMain, runMain, args } from './verify.mjs';

export const ARTIFACTS_SCHEMA = 'scm/artifact-manifest/0.1';
export const REGISTRY_LOG = 'experiments/registry/LOG.jsonl';
const LEDGER_DIR = 'experiments/ledger';
const REPORTS = 'experiments/reports/';
const C = SIGN_CODE;
/** The two paths a manifest never lists: itself and its own signature. */
const ownPaths = (manifestRel) => {
  if (typeof manifestRel !== 'string' || manifestRel === '') return new Set();
  const rel = manifestRel.replace(/\\/g, '/').replace(/^(\.\/)+/, '');
  return new Set([rel, rel + '.sig']);
};

/** The standing of the protocol a report path belongs to (the longest protocol id its first name starts with), or null. */
export function standingOf(path) {
  if (!path.startsWith(REPORTS)) return null;
  const name = path.slice(REPORTS.length).split('/')[0];
  const p = PROTOCOLS.filter((x) => name === x.id || name.startsWith(x.id + '-') || name.startsWith(x.id + '.')).sort((a, b) => b.id.length - a.id.length)[0];
  return p ? p.standing : null;
}

function filesUnder(root, rel, out, own) {
  const path = inside(root, rel);
  if (!existsSync(path)) refuse(C.CHANGED, rel + ' does not exist');
  if (statSync(path).isFile()) { if (!own.has(rel)) out.push(rel); return; }
  const names = readdirSync(path).sort();
  if (names.indexOf('result.json') >= 0 && names.indexOf('manifest.json') >= 0) {
    let status = null;
    try { status = JSON.parse(readFileSync(join(path, 'result.json'), 'utf8')).status; } catch (err) { status = null; }
    if (status !== 'complete') refuse(C.RUN, rel + ' is a run that ended "' + String(status).slice(0, 40) + '"; only a complete run is released');
  }
  for (const name of names) filesUnder(root, rel + '/' + name, out, own);
}

/** The chains of a root: [{path, text}] for the registry log and the ledgers that exist. Each is parsed, so a broken chain is refused. */
function chainsOf(root) {
  const out = [];
  if (existsSync(join(root, REGISTRY_LOG))) {
    const text = readFileSync(join(root, REGISTRY_LOG), 'utf8');
    parseLog(text);
    out.push({ path: REGISTRY_LOG, text });
  }
  const dir = join(root, LEDGER_DIR);
  for (const name of existsSync(dir) ? readdirSync(dir).sort() : []) {
    if (!name.endsWith('.jsonl')) continue;
    const text = readFileSync(join(dir, name), 'utf8');
    parseLedger(text, name.slice(0, -6));
    out.push({ path: LEDGER_DIR + '/' + name, text });
  }
  return out.filter((c) => c.text !== '');
}
const rowsOf = (text) => text.split('\n').slice(0, -1);

/**
 * The manifest of some files and folders of a root.
 * @param {string} root
 * @param {string[]} paths relative to the root
 * @param {string} [manifestRel] where the manifest will be written; it and its .sig are the only files left out
 * @returns {{json: object, text: string}}
 */
export function buildArtifacts(root, paths, manifestRel) {
  if (!Array.isArray(paths) || paths.length === 0) refuse(C.PATH, 'a manifest lists at least one file or folder');
  const roots = [...new Set(paths.map((p) => String(p).replace(/\\/g, '/').replace(/\/+$/, '')))].sort();
  const listed = [];
  const own = ownPaths(manifestRel);
  for (const rel of roots) filesUnder(root, rel, listed, own);
  const files = [...new Set(listed)].sort().map((path) => {
    const standing = standingOf(path);
    return Object.assign({ path, digest: digestBytes(readFileSync(join(root, path))) }, standing ? { standing } : {});
  });
  if (files.length === 0) refuse(C.PATH, 'the paths hold no file');
  const chains = chainsOf(root).map((c) => { const rows = rowsOf(c.text); return { path: c.path, lines: rows.length, head: digestText(rows[rows.length - 1]) }; });
  const json = { schema: ARTIFACTS_SCHEMA, roots, files, chains };
  return { json, text: canonicalJson(json) + '\n' };
}

/**
 * Check a stored manifest against the files of its root, then its signature.
 * @param {string} root
 * @param {string} manifestRel the path of ARTIFACTS.json, relative to the root
 * @param {{requireSignature?: boolean}} [o]
 * @returns {{files: object[], chains: object[], signature: {state, signer, line}}}
 */
export function verifyArtifacts(root, manifestRel, o) {
  const path = inside(root, manifestRel);
  if (!existsSync(path)) refuse(C.CHANGED, manifestRel + ' does not exist');
  const text = readFileSync(path, 'utf8');
  let m;
  try { m = JSON.parse(text); } catch (err) { refuse(C.SCHEMA, manifestRel + ' is not JSON'); }
  if (!m || m.schema !== ARTIFACTS_SCHEMA) refuse(C.SCHEMA, manifestRel + ' does not have the schema ' + ARTIFACTS_SCHEMA);
  if (Object.keys(m).sort().join(',') !== 'chains,files,roots,schema' || !Array.isArray(m.roots) || !Array.isArray(m.files) || !Array.isArray(m.chains) || canonicalJson(m) + '\n' !== text) refuse(C.SCHEMA, manifestRel + ' is not a manifest in canonical form');
  const signature = signatureOf(root, manifestRel, o);       // before the files: an untrusted list is not walked
  m.roots.forEach((r) => inside(root, r));
  const stored = new Map(m.files.map((f) => [f.path, f]));
  for (const f of m.files) {
    const p = inside(root, f.path);
    if (!existsSync(p) || !statSync(p).isFile()) refuse(C.CHANGED, f.path + ' is listed and missing');
    if (digestBytes(readFileSync(p)) !== f.digest) refuse(C.CHANGED, f.path + ' does not have the bytes the manifest lists');
  }
  const now = [];
  const own = ownPaths(manifestRel);
  for (const rel of m.roots) filesUnder(root, rel, now, own);
  for (const rel of now) if (!stored.has(rel)) refuse(C.UNLISTED, rel + ' is in a listed folder and not in the manifest');
  const live = new Map(chainsOf(root).map((c) => [c.path, rowsOf(c.text)]));
  for (const c of m.chains) {
    const rows = live.get(c.path);
    if (!rows || rows.length < c.lines || digestText(rows[c.lines - 1]) !== c.head) refuse(C.CHANGED, c.path + ' no longer holds line ' + c.lines + ' with the recorded digest: the chain was rewritten, not continued');
  }
  return { files: m.files, chains: m.chains, signature };
}

/** The lines verify prints. */
export function verifyText(v) {
  const out = ['verified: ' + v.files.length + ' file(s), ' + v.chains.length + ' chain head(s)', '  signature  ' + v.signature.line];
  for (const f of v.files) if (f.standing) out.push('  ' + f.path + '  ' + (f.standing === 'dry-run' ? 'dry run, no evidence' : f.standing));
  for (const c of v.chains) out.push('  ' + c.path + '  ' + c.lines + ' line(s), head ' + c.head.slice(0, 19) + '...');
  out.push('A signature shows who released these bytes and that they are unchanged. It does not show that a claim is true.');
  return out;
}

/** Shared by the tool and by `scm release manifest`. Writes the manifest; returns what was written. */
export function writeArtifacts(root, paths, outRel) {
  const built = buildArtifacts(root, paths, outRel);
  writeFileSync(inside(root, outRel), built.text, 'utf8');
  return built;
}

if (isMain(import.meta.url)) {
  runMain((argv) => {
    const a = args(argv, ['out', 'root'], []);
    if (!a || a.rest.length === 0 || !a.opts.out) { console.error('usage: node tools/sign/artifacts.mjs <file or folder>... --out <ARTIFACTS.json> [--root <dir>]'); return 3; }
    const built = writeArtifacts(a.opts.root ? resolve(a.opts.root[0]) : ROOT, a.rest, a.opts.out[0]);
    console.log('written: ' + a.opts.out[0] + ', ' + built.json.files.length + ' file(s), ' + built.json.chains.length + ' chain head(s). Nothing was signed.');
    return 0;
  });
}
