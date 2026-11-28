// Tests the Slack logic inside index.html against a fake Slack. No packages needed:
//   node test/run-tests.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const html = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8');
const core = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const sandbox = { URLSearchParams, setTimeout, Promise, console };
sandbox.globalThis = sandbox;
vm.runInNewContext(core, sandbox);
const C = sandbox.DMCleanup;

const ME = 'UME', HER = 'UHER', DM = 'D1', OTHER = 'C9';
const noWait = async () => {};

function reply(status, body, headers = {}) {
  return { status, headers: { get: k => headers[k.toLowerCase()] ?? null }, json: async () => body };
}

// A tiny in-memory Slack: one DM with history, threads and files.
function fakeSlack({ history = [], threads = {}, files = [], deleteErrors = {}, rateLimitOnce = [] } = {}) {
  const calls = [];
  const deleted = new Set();
  const deletedFiles = new Set();
  const limited = new Set(rateLimitOnce);
  const page = (items, p) => {
    const start = Number(p.cursor || 0), size = Number(p.limit);
    const slice = items.slice(start, start + size);
    const more = start + size < items.length;
    return { ok: true, messages: slice, has_more: more, response_metadata: { next_cursor: more ? String(start + size) : '' } };
  };
  async function fetch(url, init) {
    const method = url.replace('https://slack.com/api/', '');
    const p = Object.fromEntries(init.body);
    calls.push({ method, p, init });
    if (p.token !== 'xoxp-test') return reply(200, { ok: false, error: 'invalid_auth' });
    if (limited.has(method)) { limited.delete(method); return reply(429, {}, { 'retry-after': '1' }); }
    switch (method) {
      case 'auth.test': return reply(200, { ok: true, user_id: ME, user: 'me', team: 'Acme', team_id: 'T1' });
      case 'conversations.list': return reply(200, { ok: true, channels: [{ id: DM, user: HER }, { id: 'D2', user: ME }], response_metadata: { next_cursor: '' } });
      case 'users.info': return reply(200, { ok: true, user: { id: p.user, name: p.user, profile: { real_name: p.user === HER ? 'Her Name' : 'Me' } } });
      case 'conversations.history': return reply(200, page(history.filter(m => !deleted.has(m.ts)), p));
      case 'conversations.replies': {
        const all = [history.find(m => m.ts === p.ts), ...(threads[p.ts] || [])].filter(Boolean).filter(m => !deleted.has(m.ts));
        return reply(200, page(all, p));
      }
      case 'files.list': {
        const size = Number(p.count), pg = Number(p.page);
        const mine = files.filter(f => f.user === p.user && [...(f.channels || []), ...(f.ims || [])].includes(p.channel));
        return reply(200, { ok: true, files: mine.slice((pg - 1) * size, pg * size), paging: { pages: Math.max(1, Math.ceil(mine.length / size)) } });
      }
      case 'chat.delete': {
        if (deleteErrors[p.ts]) return reply(200, { ok: false, error: deleteErrors[p.ts] });
        if (deleted.has(p.ts)) return reply(200, { ok: false, error: 'message_not_found' });
        deleted.add(p.ts);
        return reply(200, { ok: true });
      }
      case 'files.delete': deletedFiles.add(p.file); return reply(200, { ok: true });
      case 'auth.revoke': return reply(200, { ok: true, revoked: true });
      default: return reply(200, { ok: false, error: 'unknown_method' });
    }
  }
  return { fetch, calls, deleted, deletedFiles };
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const sampleHistory = [
  { ts: '100.1', user: ME, text: 'hello' },
  { ts: '100.2', user: HER, text: 'her thread', reply_count: 3 },
  { ts: '100.3', user: 'USLACKBOT', subtype: 'tombstone', reply_count: 1 },
  { ts: '100.4', user: ME, subtype: 'thread_broadcast', thread_ts: '100.2', text: 'also sent to channel' },
  { ts: '100.5', user: ME, text: 'my DB_PASSWORD=hunter2hunter2', files: [{ id: 'F1', name: 'a.png' }], reply_count: 1 },
  ...Array.from({ length: 450 }, (_, i) => ({ ts: `200.${i + 100}`, user: i % 2 ? ME : HER, text: `bulk ${i}` }))
];
const sampleThreads = {
  '100.2': [{ ts: '100.21', user: ME, thread_ts: '100.2' }, { ts: '100.22', user: HER, thread_ts: '100.2' }, { ts: '100.4', user: ME, thread_ts: '100.2', subtype: 'thread_broadcast' }],
  '100.3': [{ ts: '100.31', user: ME, thread_ts: '100.3' }],
  '100.5': [{ ts: '100.51', user: HER, thread_ts: '100.5' }]
};

test('the token goes in the form body, with no custom headers (so browsers allow it)', async () => {
  const s = fakeSlack();
  const api = C.makeClient('xoxp-test', { fetch: s.fetch, wait: noWait });
  const me = await C.whoAmI(api);
  assert.equal(me.id, ME);
  assert.equal(s.calls[0].p.token, 'xoxp-test');
  assert.equal(s.calls[0].init.headers, undefined);
});

test('a bad token gives a plain explanation', async () => {
  const s = fakeSlack();
  const api = C.makeClient('xoxp-wrong', { fetch: s.fetch, wait: noWait });
  await assert.rejects(C.whoAmI(api), /didn’t accept that token/);
});

test('no internet: says so after 3 quick tries instead of hanging', async () => {
  let tries = 0, retries = 0;
  const api = C.makeClient('xoxp-test', {
    fetch: async () => { tries++; throw new TypeError('Failed to fetch'); },
    wait: noWait,
    onRetry: () => retries++
  });
  await assert.rejects(C.whoAmI(api), /Couldn’t reach Slack.*normal browser/);
  assert.equal(tries, 3);
  assert.equal(retries, 2);
});

test('scan finds only my messages: main history, thread replies, replies under a deleted parent, no duplicates', async () => {
  const s = fakeSlack({ history: sampleHistory, threads: sampleThreads });
  const api = C.makeClient('xoxp-test', { fetch: s.fetch, wait: noWait });
  const found = await C.scanConversation(api, DM, ME, { wait: noWait });
  const ts = found.map(m => m.ts);
  const bulkMine = sampleHistory.filter(m => m.ts.startsWith('200.') && m.user === ME).length;
  assert.equal(found.length, 4 + 1 + bulkMine);         // 100.1, 100.4, 100.5, 100.21, 100.31 + bulk
  for (const t of ['100.1', '100.4', '100.5', '100.21', '100.31']) assert.ok(ts.includes(t), t);
  for (const t of ['100.2', '100.22', '100.3', '100.51']) assert.ok(!ts.includes(t), t);
  assert.equal(new Set(ts).size, ts.length);
  assert.equal(found.find(m => m.ts === '100.21').threadTs, '100.2');
  assert.equal(found.find(m => m.ts === '100.4').threadTs, '100.2');
  assert.equal(found.find(m => m.ts === '100.1').threadTs, null);
  assert.deepEqual([...found.find(m => m.ts === '100.5').files], ['a.png']);
  assert.ok(Number(ts[0]) >= Number(ts[ts.length - 1]), 'newest first');
  assert.ok(s.calls.filter(c => c.method === 'conversations.history').length >= 3, 'history was paged');
});

test('files: only files shared nowhere else are offered for deletion', async () => {
  const files = [
    { id: 'F1', user: ME, ims: [DM] },
    { id: 'F2', user: ME, ims: [DM], channels: [OTHER] },
    { id: 'F3', user: HER, ims: [DM] },
    ...Array.from({ length: 120 }, (_, i) => ({ id: `G${i}`, user: ME, ims: [DM] }))
  ];
  const s = fakeSlack({ files });
  const api = C.makeClient('xoxp-test', { fetch: s.fetch, wait: noWait });
  const { onlyHere, elsewhere } = await C.findFiles(api, DM, ME, { wait: noWait });
  assert.equal(onlyHere.length, 121);
  assert.deepEqual([...elsewhere.map(f => f.id)], ['F2']);
  assert.ok(!onlyHere.some(f => f.id === 'F3'));
});

test('delete removes what was chosen, waits when Slack says slow down, and counts already-gone as done', async () => {
  const s = fakeSlack({ history: sampleHistory, threads: sampleThreads, rateLimitOnce: ['chat.delete'] });
  const waits = [];
  const api = C.makeClient('xoxp-test', { fetch: s.fetch, wait: async ms => { waits.push(ms); }, onWait: () => {} });
  const found = await C.scanConversation(api, DM, ME, { wait: noWait });
  s.deleted.add(found[1].ts);                       // someone already deleted this one
  const progress = { deletedMessages: [], deletedFiles: [], failed: [] };
  await C.deleteItems(api, DM, found, [{ id: 'F1' }], progress, { wait: noWait });
  assert.equal(progress.deletedMessages.length, found.length);
  assert.deepEqual(progress.deletedFiles, ['F1']);
  assert.equal(progress.failed.length, 0);
  assert.ok(waits.includes(1000), 'honoured retry-after');
  const left = await C.scanConversation(api, DM, ME, { wait: noWait });
  assert.equal(left.length, 0);
  assert.ok(s.deleted.has('100.22') === false, "her messages untouched");
});

test('stop leaves an accurate record and deletes nothing more', async () => {
  const s = fakeSlack({ history: sampleHistory });
  const api = C.makeClient('xoxp-test', { fetch: s.fetch, wait: noWait });
  const found = await C.scanConversation(api, DM, ME, { wait: noWait });
  const progress = { deletedMessages: [], deletedFiles: [], failed: [] };
  let n = 0;
  await C.deleteItems(api, DM, found, [], progress, { wait: noWait, shouldStop: () => n++ >= 10 });
  assert.equal(progress.stopped, true);
  assert.equal(progress.deletedMessages.length, 10);
  assert.equal(s.deleted.size, 10);
});

test('if the workspace forbids deleting, it stops after 5 tries with a clear reason', async () => {
  const history = Array.from({ length: 20 }, (_, i) => ({ ts: `300.${i + 10}`, user: ME }));
  const deleteErrors = Object.fromEntries(history.map(m => [m.ts, 'cant_delete_message']));
  const s = fakeSlack({ history, deleteErrors });
  const api = C.makeClient('xoxp-test', { fetch: s.fetch, wait: noWait });
  const progress = { deletedMessages: [], deletedFiles: [], failed: [] };
  await assert.rejects(C.deleteItems(api, DM, history, [], progress, { wait: noWait }), /only allow admins/);
  assert.equal(progress.failed.length, 5);
});

test('a missing permission stops at once and names it', async () => {
  const history = [{ ts: '400.1', user: ME }, { ts: '400.2', user: ME }];
  const s = fakeSlack({ history });
  const api = C.makeClient('xoxp-test', { fetch: async (u, i) => (u.endsWith('chat.delete') ? reply(200, { ok: false, error: 'missing_scope', needed: 'chat:write' }) : s.fetch(u, i)), wait: noWait });
  const progress = { deletedMessages: [], deletedFiles: [], failed: [] };
  await assert.rejects(C.deleteItems(api, DM, history, [], progress, { wait: noWait }), /chat:write/);
  assert.equal(progress.failed.length, 1);
});

test('the DM list shows names, sorted', async () => {
  const s = fakeSlack();
  const api = C.makeClient('xoxp-test', { fetch: s.fetch, wait: noWait });
  const dms = await C.listDirectMessages(api, { wait: noWait });
  assert.deepEqual([...dms.map(d => d.name)], ['Her Name', 'Me']);
});

test('permission check: reports what the token has, what is missing, and what can only be checked later', async () => {
  const s = fakeSlack({ history: [{ ts: '1.1', user: ME }] });
  const full = C.makeClient('xoxp-test', { fetch: s.fetch, wait: noWait });
  const all = await C.checkPermissions(full, ME);
  assert.deepEqual({ ...all }, { 'chat:write': null, 'files:write': null, 'im:read': true, 'users:read': true, 'files:read': true, 'im:history': true });

  // An app made with only chat:write, im:history, files:read and files:write (no im:read, no users:read)
  const noScope = needed => reply(200, { ok: false, error: 'missing_scope', needed });
  const partial = C.makeClient('xoxp-test', {
    fetch: async (u, i) => (u.endsWith('conversations.list') ? noScope('channels:read,groups:read,mpim:read,im:read')
      : u.endsWith('users.info') ? noScope('users:read') : s.fetch(u, i)),
    wait: noWait
  });
  const some = await C.checkPermissions(partial, ME);
  assert.equal(some['im:read'], false);
  assert.equal(some['users:read'], false);
  assert.equal(some['files:read'], true);
  assert.equal(some['im:history'], null, 'no DM to test history on without im:read');
  const calls = s.calls.map(c => c.method);
  assert.ok(!calls.includes('chat.delete') && !calls.includes('files.delete'), 'the check never deletes anything');
});

test('listing DMs without im:read names just that permission', async () => {
  const s = fakeSlack();
  const api = C.makeClient('xoxp-test', {
    fetch: async (u, i) => (u.endsWith('conversations.list')
      ? reply(200, { ok: false, error: 'missing_scope', needed: 'channels:read,groups:read,mpim:read,im:read' })
      : s.fetch(u, i)),
    wait: noWait
  });
  await assert.rejects(C.listDirectMessages(api, { wait: noWait }), e => /the “im:read” permission/.test(e.message) && !/channels:read/.test(e.message));
});

test('secret check flags keys and passwords but not ordinary text', () => {
  const hits = [
    'AKIAABCDEFGHIJKLMNOP', '-----BEGIN RSA PRIVATE KEY-----', 'sk-ant-api03-abcdefghijkl',
    'xoxp-1234567890-abcdef', 'postgres://user:s3cret@db.example.com/x', 'password: correcthorse',
    'DB_PASSWORD=hunter2hunter2', 'ghp_abcdefghijklmnopqrstuvwxyz', '{"api_key": "abc123def456"}'
  ];
  for (const h of hits) assert.ok(C.findSecrets(h).length, h);
  for (const ok of ['see you at lunch', 'the password reset page is broken', 'https://example.com/a/b']) {
    assert.equal(C.findSecrets(ok).length, 0, ok);
  }
});

test('the app settings ask only for the scopes the page uses', () => {
  const manifest = JSON.parse(readFileSync(fileURLToPath(new URL('../slack-app-manifest.json', import.meta.url)), 'utf8'));
  assert.deepEqual([...manifest.oauth_config.scopes.user].sort(), [...C.SCOPES].sort());
  assert.deepEqual(JSON.parse(JSON.stringify(C.MANIFEST)), manifest);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('ok   ', name); }
  catch (e) { failed++; console.log('FAIL ', name, '\n     ', e.message); }
}
console.log(failed ? `\n${failed} failed` : `\nall ${tests.length} passed`);
process.exit(failed ? 1 : 0);
