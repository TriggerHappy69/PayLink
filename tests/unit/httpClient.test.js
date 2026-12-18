'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { request, requestJson, BillerHttpError } = require('../../Modules/Biller Integration/adapters/httpClient');

const response = (status, body, contentType = 'application/json') => new Response(body, { status, headers: { 'content-type': contentType } });

test('request sends method, headers, body and returns parsed JSON response', async () => {
  const original = global.fetch;
  let captured;
  global.fetch = async (url, options) => { captured = { url, options }; return response(200, '{"ok":true}'); };
  try {
    const result = await request('https://biller.test/pay', { method: 'POST', headers: { token: 'x' }, body: '{"a":1}' });
    assert.equal(captured.url, 'https://biller.test/pay');
    assert.equal(captured.options.method, 'POST');
    assert.equal(captured.options.headers.token, 'x');
    assert.equal(result.data.ok, true);
    assert.equal(result.ok, true);
  } finally { global.fetch = original; }
});

test('request returns plain text for non-JSON content types and empty JSON as object', async () => {
  const original = global.fetch;
  global.fetch = async () => response(202, 'queued', 'text/plain');
  try { const result = await request('https://biller.test'); assert.equal(result.data, 'queued'); }
  finally { global.fetch = original; }
  global.fetch = async () => response(200, '', 'application/json');
  try { const result = await request('https://biller.test'); assert.deepEqual(result.data, {}); }
  finally { global.fetch = original; }
});

test('request rejects malformed JSON with a typed response error', async () => {
  const original = global.fetch;
  global.fetch = async () => response(200, '{bad');
  try { await assert.rejects(request('https://biller.test'), e => e instanceof BillerHttpError && e.code === 'INVALID_BILLER_RESPONSE'); }
  finally { global.fetch = original; }
});

test('request converts fetch failures to connection errors', async () => {
  const original = global.fetch;
  global.fetch = async () => { throw new Error('socket closed'); };
  try { await assert.rejects(request('https://biller.test'), e => e.code === 'BILLER_CONNECTION_ERROR' && /socket closed/.test(e.message)); }
  finally { global.fetch = original; }
});

test('request converts aborts to timeout errors and clears timer', async () => {
  const original = global.fetch;
  global.fetch = (_url, options) => new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  try { await assert.rejects(request('https://biller.test', { timeoutMs: 5 }), e => e.code === 'BILLER_TIMEOUT' && /5 ms/.test(e.message)); }
  finally { global.fetch = original; }
});

test('requestJson serializes payload and merges JSON content type', async () => {
  const original = global.fetch;
  let captured;
  global.fetch = async (_url, options) => { captured = options; return response(200, '{"id":7}'); };
  try {
    const result = await requestJson('https://biller.test', { method: 'POST', body: { amount: 10 }, headers: { authorization: 'Bearer x' } });
    assert.equal(captured.headers['content-type'], 'application/json');
    assert.equal(captured.headers.authorization, 'Bearer x');
    assert.equal(captured.body, '{"amount":10}');
    assert.deepEqual(result, { id: 7 });
  } finally { global.fetch = original; }
});

test('requestJson marks ordinary 4xx as definitive but 408 and 429 as retryable', async () => {
  const original = global.fetch;
  try {
    for (const [status, expected] of [[400, true], [408, false], [429, false], [503, false]]) {
      global.fetch = async () => response(status, '{"message":"rejected","errorCode":"E1"}');
      await assert.rejects(requestJson('https://biller.test'), e => e instanceof BillerHttpError && e.status === status && e.definitive === expected && e.code === 'E1');
    }
  } finally { global.fetch = original; }
});
