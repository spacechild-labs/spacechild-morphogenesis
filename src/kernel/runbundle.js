// The run bundle: the one shape a finished run has when it is written down, as file names and their texts.
// `scm run` writes these texts into a folder; the studio and later tools can hold the same texts in memory.
// This file reads no file and no clock: it turns a RunResult into texts and texts back into a RunResult.
//
//   manifest.json        canonical JSON of the manifest, one line
//   inputs.json          canonical JSON of the inputs, one line
//   trace.jsonl          one canonical line per record (raw state, every tick)
//   observations.jsonl   derived features
//   events.jsonl         observed symbols
//   annotations.jsonl    operation labels, kept apart
//   result.json          everything else of the RunResult (status, ticks, digests, metrics, validity, ...)
//                        plus "artifacts": the SHA-256 of each of the six files above
//
// meta.json (machine facts and wall-clock time) is written by the command line next to these. It is not part
// of the bundle and is under no digest.

import { ScmError } from './errors.js';
import { ERR } from './contracts.js';
import { canonicalJson, digestText, toJsonl } from './digest.js';
import { modelDigest, parseJsonStrict } from './manifest2.js';

/** The four record lists of a RunResult; each is one .jsonl file. */
export const RUN_LISTS = Object.freeze(['trace', 'observations', 'events', 'annotations']);

/** The six files that "artifacts" in result.json describes, in the order they are written. */
export const RUN_DATA_FILES = Object.freeze(['manifest.json', 'inputs.json', 'trace.jsonl', 'observations.jsonl', 'events.jsonl', 'annotations.jsonl']);

/** Every file of a bundle, in the order it is written. */
export const RUN_BUNDLE_FILES = Object.freeze(RUN_DATA_FILES.concat(['result.json']));

/** The part of a RunResult that goes into result.json: every field but the manifest, the inputs and the four lists. */
export function summaryOf(result) {
  const summary = {};
  for (const k of Object.keys(result)) {
    if (k !== 'manifest' && k !== 'inputs' && RUN_LISTS.indexOf(k) < 0) summary[k] = result[k];
  }
  return summary;
}

/**
 * A RunResult as texts.
 * @param {object} result a RunResult (docs/CONTRACTS.md, section 5)
 * @returns {{files: {[name: string]: string}, artifacts: {[name: string]: string}}}
 *   files = the seven texts, keyed by file name, in the order of RUN_BUNDLE_FILES;
 *   artifacts = the SHA-256 of each of the six data files, as written into result.json
 */
export function toRunBundle(result) {
  const files = {};
  const artifacts = {};
  const put = (name, text) => {
    files[name] = text;
    artifacts[name] = digestText(text);
  };
  put('manifest.json', canonicalJson(result.manifest) + '\n');
  put('inputs.json', canonicalJson(result.inputs) + '\n');
  for (const name of RUN_LISTS) put(name + '.jsonl', toJsonl(result[name]));
  const summary = summaryOf(result);
  summary.artifacts = artifacts;
  files['result.json'] = JSON.stringify(summary, null, 2) + '\n';
  return { files, artifacts: Object.assign({}, artifacts) };
}

function fail(code, message) {
  throw new ScmError(code, message);
}

/**
 * Texts back into a RunResult, checked against the digests in result.json.
 *
 * What is checked:
 *   - each .jsonl text against the digest of its list in result.json ("digests");
 *   - the manifest against "modelDigest";
 *   - with check 'bytes' (the default): each of the six data files, byte for byte, against "artifacts",
 *     before any of them is parsed. One changed byte in any of the six is E_DIGEST_MISMATCH.
 *   - with check 'lists': only the first two. This is what the command line has always accepted for a run
 *     folder, and it reads the texts in the same order as before (result, manifest, inputs, then each list).
 * What is NOT checked here: result.json itself has no digest over it. A change in its summary fields
 * (metrics, validity, counts) is found by a rerun (`scm replay --verify`), not by this function.
 *
 * @param {{[name: string]: string}} files the seven texts; a property may be a getter that reads on demand
 * @param {{check?: 'bytes'|'lists', where?: string, pathOf?: (name: string) => string}} [opts]
 *        where = a name for the bundle in messages (a folder); pathOf = the path to name in a parse message
 * @returns {object} the RunResult
 * @throws {ScmError} E_MANIFEST (a text is missing or is not JSON), E_DIGEST_MISMATCH
 */
export function fromRunBundle(files, opts) {
  const o = opts || {};
  const check = o.check === undefined ? 'bytes' : o.check;
  if (check !== 'bytes' && check !== 'lists') throw new TypeError('fromRunBundle: check is "bytes" or "lists"');
  const where = o.where ? ' in ' + o.where : '';
  const tail = (name) => (typeof o.pathOf === 'function' ? ': ' + o.pathOf(name) : '');
  if (!files || typeof files !== 'object') fail(ERR.MANIFEST, 'a run bundle is an object of file texts');

  const cache = {};
  const text = (name) => {
    if (cache[name] === undefined) {
      const t = files[name];
      if (typeof t !== 'string') fail(ERR.MANIFEST, name + ' not found' + where);
      cache[name] = t.charCodeAt(0) === 0xfeff ? t.slice(1) : t; // a byte-order mark is not part of the content
    }
    return cache[name];
  };
  const json = (name) => {
    const t = text(name); // a missing text is reported as it is, not as a parse fault
    try {
      return parseJsonStrict(t);
    } catch (err) {
      if (err instanceof ScmError) fail(ERR.MANIFEST, name + ': ' + err.message.replace(/^E_[A-Z_]+: /, '') + tail(name));
      throw err;
    }
  };
  const lines = (name) => {
    const out = [];
    const rows = text(name).split('\n');
    for (let i = 0; i < rows.length; i++) {
      if (rows[i] === '') continue;
      try {
        out.push(JSON.parse(rows[i]));
      } catch (err) {
        fail(ERR.MANIFEST, name + ' line ' + (i + 1) + ' is not JSON' + tail(name));
      }
    }
    return out;
  };
  const isResult = (r) => Boolean(r) && typeof r === 'object' && Boolean(r.digests) && Boolean(r.artifacts);
  const notAResult = () => fail(ERR.MANIFEST, 'result.json' + where + ' is not a result written by scm run');

  const result = json('result.json');
  if (check === 'bytes') {
    if (!isResult(result)) notAResult();
    for (const name of RUN_DATA_FILES) {
      if (digestText(text(name)) !== result.artifacts[name]) {
        fail(ERR.DIGEST_MISMATCH, name + where + ' is not the file result.json describes');
      }
    }
  }
  const manifest = json('manifest.json');
  const inputs = json('inputs.json');
  if (!isResult(result)) notAResult();
  const run = Object.assign({}, result, { manifest, inputs });
  delete run.artifacts;
  for (const list of RUN_LISTS) {
    const name = list + '.jsonl';
    if (digestText(text(name)) !== result.digests[list]) {
      fail(ERR.DIGEST_MISMATCH, name + where + ' is not the file result.json describes');
    }
    run[list] = lines(name);
  }
  if (modelDigest(manifest) !== result.modelDigest) {
    fail(ERR.DIGEST_MISMATCH, 'manifest.json' + where + ' is not the manifest result.json describes');
  }
  return run;
}

/**
 * Compare the summary stored in result.json with the result of a rerun, field by field.
 * The summary (metrics, validity, counts) is under none of the five digests, so each field is compared
 * directly. Left out: the manifest, the inputs and the lists (they have digests), "digests" and "status"
 * (the caller compares them), and "artifacts" of the stored file (file digests, not part of a RunResult).
 * @param {object} stored the parsed result.json
 * @param {object} rerun the RunResult of the rerun
 * @returns {{artifact: string, expected: string, actual: string}[]} empty when every field matches
 */
export function summaryMismatches(stored, rerun) {
  const mismatches = [];
  for (const k of Object.keys(rerun)) {
    if (k === 'manifest' || k === 'inputs' || RUN_LISTS.indexOf(k) >= 0 || k === 'digests' || k === 'status') continue;
    const want = canonicalJson(rerun[k]);
    const have = stored[k] === undefined ? 'missing' : canonicalJson(stored[k]);
    if (want !== have) mismatches.push({ artifact: 'result.json field "' + k + '"', expected: have.slice(0, 200), actual: want.slice(0, 200) });
  }
  for (const k of Object.keys(stored)) {
    if (k !== 'artifacts' && rerun[k] === undefined) mismatches.push({ artifact: 'result.json field "' + k + '"', expected: 'not present in a rerun', actual: 'present in the stored file' });
  }
  return mismatches;
}
