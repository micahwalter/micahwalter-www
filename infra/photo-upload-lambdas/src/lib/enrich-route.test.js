/** POST /{id}/enrich, run through the real handler with AWS replaced. */
const { afterEach, describe, it, mock } = require('node:test');
const assert = require('node:assert/strict');
const { EventBridgeClient } = require('@aws-sdk/client-eventbridge');
const { sign } = require('./token');

const HMAC = 'test-key';
const photos = {
  1: { id: '1', enrichmentStatus: 'pending' },
  2: { id: '2', enrichmentStatus: 'complete' },
  3: { id: '3', enrichmentStatus: 'failed' },
};
const stub = (file, exports) => {
  const id = require.resolve(file);
  require.cache[id] = { id, filename: id, loaded: true, exports };
};
stub('./secrets', { getSecret: async () => ({ hmac: HMAC }) });
stub('./photos-db', { getPhoto: async (id) => photos[id] || null });
const { handler } = require('../photos-api');

const request = (id, { token = sign(HMAC, 60), body } = {}) =>
  handler({
    routeKey: 'POST /{id}/enrich',
    rawPath: `/photos/${id}/enrich`,
    pathParameters: { id },
    requestContext: { http: { method: 'POST' } },
    headers: { authorization: `Bearer ${token}` },
    body,
  });
const bus = (result) => mock.method(EventBridgeClient.prototype, 'send', async () => result);

describe('POST /{id}/enrich', () => {
  afterEach(() => mock.restoreAll());

  it('asks the enricher for a photo that is pending or failed', async () => {
    const send = bus({ FailedEntryCount: 0 });
    for (const id of ['1', '3']) assert.equal((await request(id)).statusCode, 202);
    const entries = send.mock.calls.map((c) => c.arguments[0].input.Entries[0]);
    assert.deepEqual(entries.map((e) => [e.Source, e.DetailType, e.Detail]), [
      ['micahwalter.photos', 'PhotoPendingEnrichment', '{"photoId":"1"}'],
      ['micahwalter.photos', 'PhotoPendingEnrichment', '{"photoId":"3"}'],
    ]);
  });

  it('refuses without asking the enricher', async () => {
    const send = bus({ FailedEntryCount: 0 });
    assert.equal((await request('1', { token: 'wrong.token' })).statusCode, 401);
    assert.equal((await request('1', { token: sign(HMAC, -1) })).statusCode, 401);
    assert.equal((await request('2')).statusCode, 400);
    assert.equal((await request('9')).statusCode, 404);
    assert.equal((await request('galleries')).statusCode, 404);
    assert.equal((await request('1', { body: '{' })).statusCode, 400);
    assert.equal(send.mock.callCount(), 0);
  });

  it('reports a failure when the event bus refuses the request', async () => {
    mock.method(console, 'error', () => {});
    bus({ FailedEntryCount: 1, Entries: [{ ErrorMessage: 'nope' }] });
    assert.equal((await request('1')).statusCode, 500);
  });
});
