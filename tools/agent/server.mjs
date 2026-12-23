#!/usr/bin/env node
// The agent tool surface: the verbs of src/surface/verbs.js over standard input and output.
// Node only, no dependency, no vendor kit. It listens on no port and opens no connection: one process, one
// session, lines in and lines out. Contract: docs/AGENT.md.
//
//   node tools/agent/server.mjs --session <name> [--handle <opaque handle>] [--root <dir>]
//   node tools/agent/server.mjs --tools            print the tool list (tools/agent/tools.json is this text)
//
// One JSON object per line, in the framing of JSON-RPC 2.0, with two methods:
//   {"jsonrpc":"2.0","id":1,"method":"tools"}                                     -> {"id":1,"result":{"tools":[...]}}
//   {"jsonrpc":"2.0","id":2,"method":"call","params":{"verb":"list_laws","args":{}}}
//                                       -> {"id":2,"result":{"ok":true,"value":{...}}} or {"ok":false,"code","message"}
// A refusal of a verb is a result, not an error. An error is a line that could not be read as a request:
//   {"id":null,"error":{"code":"E_SURFACE_LINE","message":"..."}}
// A line longer than 1 MiB is dropped unread and answered with that error; the session goes on.
// It was tried with the tests of this repository only, and with no outside client.

import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { ScmError } from '../../src/kernel/errors.js';
import { call, toolList } from '../../src/surface/verbs.js';
import { fsHost } from './store-fs.mjs';

export const MAX_LINE_BYTES = 1024 * 1024;
export const LINE_CODE = 'E_SURFACE_LINE';
export const INTERNAL_CODE = 'E_SURFACE_INTERNAL';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The text of tools/agent/tools.json: the verb table as data. */
export function toolsText() {
  return JSON.stringify({ schema: 'scm/agent-tools/0.1', tools: toolList() }, null, 2) + '\n';
}

const fault = (id, code, message) => JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } });

/**
 * One session: a function from a request line to an answer line. It never throws.
 * @param {object} host what fsHost (./store-fs.mjs) or memoryHost (src/surface/hosts.js) makes
 * @returns {(line: string) => string}
 */
export function createSession(host) {
  return function answer(line) {
    let id = null;
    try {
      let req;
      try { req = JSON.parse(line); } catch (err) { return fault(null, LINE_CODE, 'the line is not JSON'); }
      if (!req || typeof req !== 'object' || Array.isArray(req)) return fault(null, LINE_CODE, 'a request is one JSON object');
      if (typeof req.id === 'string' || typeof req.id === 'number') id = req.id;
      if (req.method === 'tools') return JSON.stringify({ jsonrpc: '2.0', id, result: { tools: toolList() } });
      if (req.method !== 'call') return fault(id, LINE_CODE, 'the methods are "tools" and "call"');
      const p = req.params;
      if (!p || typeof p !== 'object' || Array.isArray(p) || Object.keys(p).some((k) => k !== 'verb' && k !== 'args')) return fault(id, LINE_CODE, 'params holds verb and args, nothing else');
      return JSON.stringify({ jsonrpc: '2.0', id, result: call(host, p.verb, p.args) });
    } catch (err) {
      // A bug, or a fault of the file system. It is said, and the session goes on.
      return fault(id, err instanceof ScmError ? err.code : INTERNAL_CODE, String(err && err.message ? err.message : err).slice(0, 400));
    }
  };
}

/**
 * Cut a byte stream into lines without ever holding more than the limit of one line.
 * @param {(line: string) => void} onLine
 * @param {() => void} onOversize called once for each line that passed the limit; its bytes are dropped
 * @returns {{push(chunk: Buffer): void, end(): void}}
 */
export function lineCutter(onLine, onOversize) {
  let parts = [];
  let held = 0;
  let dropping = false;
  return {
    push(chunk) {
      let at = 0;
      while (at < chunk.length) {
        const nl = chunk.indexOf(10, at);
        const stop = nl < 0 ? chunk.length : nl;
        if (!dropping) {
          if (held + (stop - at) > MAX_LINE_BYTES) { dropping = true; parts = []; held = 0; onOversize(); } else if (stop > at) { parts.push(chunk.subarray(at, stop)); held += stop - at; }
        }
        if (nl < 0) return;
        if (!dropping) {
          const text = Buffer.concat(parts).toString('utf8').replace(/\r$/, '');
          if (text.trim() !== '') onLine(text);
        }
        parts = [];
        held = 0;
        dropping = false;
        at = nl + 1;
      }
    },
    end() {
      if (!dropping && held > 0) onLine(Buffer.concat(parts).toString('utf8').replace(/\r$/, ''));
      parts = [];
      held = 0;
    },
  };
}

function options(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--(session|handle|root)$/.exec(argv[i]);
    if (argv[i] === '--tools') o.tools = true;
    else if (m && i + 1 < argv.length) { o[m[1]] = argv[i + 1]; i += 1; } else return null;
  }
  return o;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const o = options(process.argv.slice(2));
  if (!o || (!o.tools && !o.session)) {
    process.stderr.write('usage: node tools/agent/server.mjs --session <name> [--handle <opaque handle>] [--root <dir>]\n       node tools/agent/server.mjs --tools\n');
    process.exitCode = 3;
  } else if (o.tools) {
    process.stdout.write(toolsText());
  } else {
    let answer = null;
    try {
      answer = createSession(fsHost({ root: o.root === undefined ? ROOT : o.root, session: o.session, handle: o.handle, role: 'agent' }));
    } catch (err) {
      process.stderr.write('refused: ' + String(err && err.message ? err.message : err) + '\n');
      process.exitCode = 2;
    }
    if (answer) {
      const cutter = lineCutter(
        (line) => process.stdout.write(answer(line) + '\n'),
        () => process.stdout.write(fault(null, LINE_CODE, 'a line longer than ' + MAX_LINE_BYTES + ' bytes was dropped unread') + '\n'));
      process.stdin.on('data', (chunk) => cutter.push(chunk));
      process.stdin.on('end', () => cutter.end());
    }
  }
}
