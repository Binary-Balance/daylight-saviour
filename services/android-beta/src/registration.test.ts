import { RestError, TableClient } from '@azure/data-tables';
import { HttpRequest } from '@azure/functions';
import assert from 'node:assert/strict';
import test from 'node:test';
import { registrationHandler, type Registration } from './registration.ts';

const origin = 'https://site.example.test';
const contact = {
  name: ' Jo ',
  email: ' Jo+Test@Example.invalid ',
  website: '',
};
const body = JSON.stringify(contact);
function request(
  text = body,
  headers: Record<string, string> = {},
  method = 'POST',
) {
  return new HttpRequest({
    method,
    url: 'https://api.example.test/android-beta',
    headers: {
      origin,
      'content-type': 'application/json; charset=utf-8',
      ...headers,
    },
    body: { string: text },
  });
}

test('an atomic insert saves one canonical contact and never exposes a duplicate', async () => {
  const rows = new Map<string, Registration>();
  const register = registrationHandler(origin, {
    async createEntity(row) {
      if (rows.has(row.rowKey))
        throw Object.assign(new RestError(row.email, { statusCode: 409 }), {
          details: { errorCode: 'EntityAlreadyExists' },
        });
      rows.set(row.rowKey, row);
    },
  });
  const first = await register(request());
  assert.deepEqual(first, {
    status: 204,
    headers: { 'Cache-Control': 'no-store' },
  });
  const repeated = await register(
    request(
      JSON.stringify({
        ...contact,
        name: 'Replacement',
        email: 'jo+test@example.invalid',
      }),
    ),
  );
  assert.deepEqual(first, repeated);
  assert.equal(rows.size, 1);
  const [row] = rows.values();
  assert.ok(row);
  assert.match(row.rowKey, /^[a-f0-9]{64}$/);
  assert.equal(new Date(row.registeredAt).toISOString(), row.registeredAt);
  assert.deepEqual(row, {
    partitionKey: 'android',
    rowKey: row.rowKey,
    name: 'Jo',
    email: 'jo+test@example.invalid',
    registeredAt: row.registeredAt,
    status: 'registered',
  });
});

test('rejects invalid submissions before storage', async () => {
  const store = {
    async createEntity() {
      assert.fail('unexpected write');
    },
  };
  for (const [input, expected] of [
    [request(body, { origin: 'https://other.example.test' }), 403],
    [request(body, {}, 'PUT'), 405],
    [request(body, { 'content-type': 'text/plain' }), 415],
    [request(body, { 'content-length': '2049' }), 413],
    [request('é'.repeat(1025)), 413],
    [request('{'), 400],
    [request('null'), 400],
    [request('[]'), 400],
    [request('{}'), 400],
  ] as const)
    assert.equal(
      (await registrationHandler(origin, store)(input)).status,
      expected,
    );
  assert.equal((await registrationHandler('', store)(request())).status, 403);
  for (const invalid of [
    { name: '   ' },
    { name: 'A\u0000B' },
    { name: '42' },
    { name: 'a'.repeat(81) },
    { email: 'j@localhost' },
    { email: 'bad..name@example.invalid' },
    { email: 'x@.example.invalid' },
    { email: 'a@b.c@d' },
    { email: 42 },
    { email: 'a'.repeat(65) + '@example.invalid' },
    { website: 'spam' },
    { website: undefined },
    { status: 'invited' },
  ]) {
    const input = request(JSON.stringify({ ...contact, ...invalid }));
    assert.equal((await registrationHandler(origin, store)(input)).status, 400);
  }
});

test('storage failures including other conflicts are opaque and retryable', async () => {
  for (const failure of [
    new Error(body),
    Object.assign(new RestError(body, { statusCode: 409 }), {
      details: { errorCode: 'TableBeingDeleted' },
    }),
  ]) {
    const register = registrationHandler(origin, {
      async createEntity() {
        throw failure;
      },
    });
    assert.deepEqual(await register(request()), {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
});

test('limits bursts per address and worker and resets after a minute', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  const register = registrationHandler(origin, { async createEntity() {} });
  for (let i = 0; i < 30; i++) {
    const ip = '192.0.2.' + Math.floor(i / 6) + ':' + (9000 + i);
    assert.equal(
      (await register(request(body, { 'client-ip': ip }))).status,
      204,
    );
    if (i === 5)
      assert.equal(
        (await register(request(body, { 'client-ip': '192.0.2.0' }))).status,
        429,
      );
  }
  assert.equal((await register(request())).status, 429);
  t.mock.timers.tick(60_000);
  assert.equal((await register(request())).status, 204);
});

test('the Tables client distinguishes an existing row from other conflicts', async () => {
  for (const [code, status] of [
    ['EntityAlreadyExists', 204],
    ['TableBeingDeleted', 503],
  ] as const) {
    const table = new TableClient(
      'https://storage.example.test',
      'AndroidBeta',
      {
        httpClient: {
          async sendRequest(request) {
            // Let the real SDK parse a Table Storage conflict without a network call.
            const { headers } = request;
            headers.set('content-type', 'application/json');
            return {
              request,
              headers,
              status: 409,
              bodyAsText: JSON.stringify({ 'odata.error': { code } }),
            };
          },
        },
      },
    );
    const register = registrationHandler(origin, table);
    assert.deepEqual(await register(request(body)), {
      status,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
});
