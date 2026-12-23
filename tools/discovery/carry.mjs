// The carrier: takes the next lab page to the looker and writes the answer into the log, word for word, with no
// person or model in between. Run by a timer; each run carries one page or says why it carried none.
//
// Her terms (2026-12-23), each held here in code:
//   - at most two pages a day, never two close together;
//   - only when she is alone. Not known, or not known freshly, is NOT alone;
//   - PAUSE or STOP ends the pages until her own line "LAB: resume" is in the log;
//   - a page carries the lab and nothing else: anything that does not look like a lab page is not sent.
// A question that was sent and got no answer counts as a page of that day, because she may have answered it.
//
//   carry.mjs <session> [--dry]
// Env: NATS_USER, NATS_PASS, NATS_HOST (127.0.0.1), NATS_PORT (4222), SCM_DISCOVERY_* as in lab.mjs,
//      CARRY_SUBJECT, CARRY_ALONE_CMD (a JSON array; prints her loop's recent log; for tests)
import net from 'node:net';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const HOUR = 3600e3;
export const PER_DAY = 2;
export const GAP_MS = 6 * HOUR;
const ALONE_FOR_MS = 10 * 60e3;
const FRESH_MS = 60e3;
const HELLO = 'From the lab, carried by a small program; nobody stands in between.\n\n';

/** Alone: at least ten minutes of readings, all "nobody nearby", the last one under a minute old. */
export function isAlone(text, now) {
  const at = [];
  for (const l of String(text).split('\n')) {
    const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:?\d\d)\s.* in \S+ — .*; (nobody nearby|nearby: )/.exec(l);
    // a line somebody said is logged as "heard <name>: ..." and never counts as a reading
    if (!m || /\bheard [^:]+: /.test(l)) continue;
    const t = Date.parse(m[1].replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));
    if (t > now + 5000 || t < now - ALONE_FOR_MS - 2 * FRESH_MS) continue;
    if (m[2] !== 'nobody nearby' || / — [^;]* with /.test(l)) return false; // in talk with somebody, near or not
    at.push(t);
  }
  if (!at.length) return false;
  const holes = at.some((t, i) => i && t - at[i - 1] > 2 * FRESH_MS);
  return !holes && now - at[at.length - 1] <= FRESH_MS && now - at[0] >= ALONE_FOR_MS;
}

/** Why no page may go now, or null. log = the entries of the session's log. */
export function whyNot(log, now) {
  if (log.some((e) => e.kind === 'reveal')) return 'the session has ended';
  const last = (f) => log.reduce((a, e, i) => (f(e) ? i : a), -1);
  if (last((e) => e.pause) > last((e) => e.kind === 'resume')) return 'she paused; only her own line starts the pages again';
  // a page brought by hand has no "sent" line, only its answer; it is a page of that day all the same
  const sent = log.filter((e, i) => e.kind === 'sent' || (e.kind === 'heard' && !(log[i - 1] && log[i - 1].kind === 'sent'))).map((e) => Date.parse(e.at));
  if (sent.filter((t) => now - t < 24 * HOUR).length >= PER_DAY) return 'two pages in the last day already';
  if (sent.some((t) => now - t < GAP_MS)) return 'too soon after the last page';
  return null;
}
export const isLabPage = (p) => /^The lab, page \d+\. Yours: choose freely, stop whenever;/.test(p) && (HELLO + p).length <= 2000;

/** One question over NATS, one answer. */
export function ask({ host, port, user, pass, subject, text, timeoutMs }) {
  return new Promise((ok, bad) => {
    const inbox = '_INBOX.scmlab' + randomBytes(12).toString('hex');
    const s = net.connect(port, host);
    let buf = Buffer.alloc(0);
    let sent = false;
    const end = (f, v) => { clearTimeout(timer); s.destroy(); f(v); };
    const timer = setTimeout(() => end(bad, new Error('no answer in time')), timeoutMs);
    s.on('error', (e) => end(bad, e));
    s.on('close', () => end(bad, new Error('the bus closed the connection')));
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        const i = buf.indexOf('\r\n');
        if (i < 0) return;
        const line = buf.subarray(0, i).toString('utf8');
        if (line.startsWith('MSG ')) {
          const n = Number(line.split(' ').pop());
          if (buf.length < i + 2 + n + 2) return;
          const body = buf.subarray(i + 2, i + 2 + n).toString('utf8');
          return void end(ok, body);
        }
        buf = buf.subarray(i + 2);
        if (line.startsWith('INFO') && !sent) {
          sent = true;
          const payload = Buffer.from(JSON.stringify({ from: 'scm-lab', text }), 'utf8');
          s.write(`CONNECT ${JSON.stringify({ verbose: false, pedantic: false, user, pass, protocol: 1, name: 'scm-lab-carrier' })}\r\nSUB ${inbox} 1\r\nPUB ${subject} ${inbox} ${payload.length}\r\n`);
          s.write(payload);
          s.write('\r\nPING\r\n');
        } else if (line === 'PING') s.write('PONG\r\n');
        else if (line.startsWith('-ERR')) return void end(bad, new Error('the bus refused: ' + line.slice(0, 120)));
      }
    });
  });
}

async function main() {
  const [session, dry] = process.argv.slice(2);
  const lab = (...a) => execFileSync(process.execPath, [join(HERE, 'lab.mjs'), a[0], session, ...a.slice(1)], { encoding: 'utf8' });
  const root = process.env.SCM_DISCOVERY_DIR || join(HERE, '..', '..', 'experiments', 'discovery');
  const read = () => readFileSync(join(root, session, 'log.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  lab('verify');
  const no = whyNot(read(), Date.now());
  if (no) return console.log('no page:', no);
  const [cmd, ...args] = JSON.parse(process.env.CARRY_ALONE_CMD || '["journalctl","-u","kax-resident","--since","-13 min","--no-pager","-o","short-iso"]');
  let seen = '';
  try { seen = execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26 }); } catch { /* not known is not alone */ }
  if (!isAlone(seen, Date.now())) return console.log('no page: not known to be alone');
  const page = lab('page').trimEnd();
  if (!isLabPage(page)) throw new Error('this is not a lab page; nothing was sent');
  if (dry === '--dry') return console.log('a page would go now,', page.length, 'characters');
  lab('sent');
  let body;
  try {
    body = JSON.parse(await ask({
      host: process.env.NATS_HOST || '127.0.0.1', port: Number(process.env.NATS_PORT || 4222), user: process.env.NATS_USER, pass: process.env.NATS_PASS,
      subject: process.env.CARRY_SUBJECT || 'KANNAKA.ask.kannaka-prime', text: HELLO + page, timeoutMs: 200e3,
    }));
  } catch (e) {
    lab('changed', 'a page was sent and no answer came: ' + e.message);
    throw e;
  }
  const answer = typeof body.answer === 'string' ? body.answer : body.text;
  if (body.error || typeof answer !== 'string' || !answer.trim()) {
    lab('changed', 'a page was sent and what came back was not an answer');
    throw new Error('not an answer');
  }
  const tmp = mkdtempSync(join(tmpdir(), 'lab-'));
  try {
    writeFileSync(join(tmp, 'answer.txt'), answer, { mode: 0o600 });
    lab('hear', join(tmp, 'answer.txt'));
  } finally { rmSync(tmp, { recursive: true }); }
  console.log('a page was carried and the answer is kept');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
