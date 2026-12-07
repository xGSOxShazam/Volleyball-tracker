import test from 'node:test';
import assert from 'node:assert/strict';
import { createGitHubSync } from '../docs/sync.mjs';

const config = { repo: 'owner/private-repo', token: 'test-token' };
const local = { id: 'a', time: 1, type: 'player', value: 'Test Player' };
const remote = { id: 'b', time: 2, type: 'player', value: 'Test Family Player' };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
const file = (events, sha) => ({
  type: 'file', encoding: 'base64', sha,
  content: Buffer.from(JSON.stringify({ version: 1, events })).toString('base64'),
});

test('rejects public repositories before reading or writing data', async () => {
  let calls = 0;
  const { exchange } = createGitHubSync({ fetcher: async () => {
    calls++;
    return json({ private: false });
  } });
  await assert.rejects(exchange(config, () => [local], assert.fail), /requires a private repository/);
  assert.equal(calls, 1);
});

test('merges two devices after a concurrent write and preserves conflict changes', async () => {
  let writes = 0;
  let reads = 0;
  const { exchange } = createGitHubSync({ fetcher: async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    if (!url.includes('/contents/')) return json({ private: true, default_branch: 'main' });
    if (options.method !== 'PUT') return ++reads === 1 ? json({}, 404) : json(file([remote], 'new'));
    if (++writes === 1) return json({}, 409);
    const request = JSON.parse(options.body);
    assert.equal(request.sha, 'new');
    const data = JSON.parse(Buffer.from(request.content, 'base64'));
    assert.deepEqual(data.events, [local, remote]);
    return json({}, 201);
  } });
  await exchange(config, () => [local], events => assert.deepEqual(events, [local, remote]));
  assert.equal(writes, 2);
});

test('reads long activity logs through the immutable blob endpoint', async () => {
  const { exchange } = createGitHubSync({ fetcher: async (url, options) => {
    if (url.includes('/git/blobs/')) {
      assert.ok(url.endsWith('/big-log'));
      assert.equal(options.headers.Accept, 'application/vnd.github.raw+json');
      return json({ version: 1, events: [remote] });
    }
    if (url.includes('/contents/')) {
      assert.equal(options.method, undefined);
      return json({ type: 'file', encoding: 'none', sha: 'big-log' });
    }
    return json({ private: true, default_branch: 'main' });
  } });
  await exchange(config, () => [], events => assert.deepEqual(events, [remote]));
});
