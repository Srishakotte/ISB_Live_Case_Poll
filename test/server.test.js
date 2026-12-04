// End-to-end checks through real HTTP, so routes + admin key + hidden results stay working.
const test = require('node:test');
const assert = require('node:assert');
process.env.ADMIN_KEY = 'test-key'; // fixed key for tests (dotenv never overrides an existing value)
const { createApp } = require('../server');

test('full flow over HTTP', async (t) => {
  const server = createApp().listen(0);
  t.after(() => server.close());
  const base = `http://localhost:${server.address().port}`;
  const call = async (path, { method = 'GET', body, key } = {}) => {
    const headers = { 'Content-Type': 'application/json' };
    if (key) headers['x-admin-key'] = key;
    const res = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json() };
  };
  const KEY = 'test-key';

  assert.strictEqual((await call('/api/admin/poll', { method: 'POST', body: {} })).status, 401);

  const created = await call('/api/admin/poll', {
    method: 'POST', key: KEY, body: { question: 'Enter India?', options: ['Yes', 'No'] },
  });
  assert.strictEqual(created.status, 200);
  const pollId = created.data.poll.id;

  const voted = await call('/api/vote', { method: 'POST', body: { pollId, optionId: 'o1', voterId: 'a' } });
  assert.deepStrictEqual(voted.data, { ok: true });

  let pub = (await call('/api/poll')).data.poll;
  assert.strictEqual(pub.totalVotes, 1);
  assert.strictEqual(pub.options[0].votes, null); // hidden

  await call('/api/admin/reveal', { method: 'POST', key: KEY });
  pub = (await call('/api/poll')).data.poll;
  assert.strictEqual(pub.options[0].votes, 1);

  await call('/api/admin/close', { method: 'POST', key: KEY });
  const late = await call('/api/vote', { method: 'POST', body: { pollId, optionId: 'o2', voterId: 'b' } });
  assert.strictEqual(late.status, 409);

  const bad = await fetch(base + '/api/vote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
  assert.strictEqual(bad.status, 400);
});
