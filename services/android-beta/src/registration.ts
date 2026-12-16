import { RestError } from '@azure/data-tables';
import { createHash } from 'node:crypto';
import type { HttpRequest, HttpResponseInit } from '@azure/functions';

export interface Registration {
  partitionKey: 'android';
  rowKey: string;
  name: string;
  email: string;
  registeredAt: string;
  status: 'registered';
}

interface Store {
  createEntity(row: Registration): Promise<unknown>;
}

function details(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  if (
    !('name' in value) ||
    typeof value.name !== 'string' ||
    !('email' in value) ||
    typeof value.email !== 'string' ||
    !('website' in value) ||
    value.website !== '' ||
    Object.keys(value).length !== 3
  )
    return;
  const name = value.name.trim();
  const email = value.email.trim().toLowerCase();
  if (!/\p{L}/u.test(name) || name.length > 80 || /\p{Cc}/u.test(name)) return;

  const [local, domain, extra] = email.split('@');
  if (
    !local ||
    !domain ||
    extra !== undefined ||
    email.length > 254 ||
    local.length > 64 ||
    !/^[a-z0-9][a-z0-9._%+'-]*$/.test(local) ||
    local.endsWith('.') ||
    local.includes('..') ||
    !domain.includes('.') ||
    !domain
      .split('.')
      .every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
  )
    return;
  return { name, email };
}

function response(status: number): HttpResponseInit {
  return { status, headers: { 'Cache-Control': 'no-store' } };
}

// Keep the burst limit bounded even if every request names a different client.
// Client addresses are local to the worker and cleared on the next window.
export function registrationHandler(origin: string, store: Store) {
  const clients = new Map<string, number>();
  let windowEnd = 0;
  let attempts = 0;
  return async function register(request: HttpRequest) {
    if (!origin || request.headers.get('origin') !== origin)
      return response(403);
    if (request.method !== 'POST') return response(405);
    if (
      request.headers
        .get('content-type')
        ?.split(';')[0]
        ?.trim()
        .toLowerCase() !== 'application/json'
    )
      return response(415);
    if (Number(request.headers.get('content-length')) > 2048)
      return response(413);

    const now = Date.now();
    if (now >= windowEnd) {
      clients.clear();
      attempts = 0;
      windowEnd = now + 60_000;
    }
    const address =
      request.headers
        .get('client-ip')
        ?.replace(/^(\d+\.\d+\.\d+\.\d+|\[[\da-f:]+\]):\d+$/i, '$1') ??
      'unknown';
    const used = clients.get(address) ?? 0;
    if (used >= 6 || attempts >= 30) return response(429);
    clients.set(address, used + 1);
    attempts++;

    let contact;
    try {
      const body = await request.text();
      if (Buffer.byteLength(body) > 2048) return response(413);
      contact = details(JSON.parse(body));
    } catch {
      return response(400);
    }
    if (!contact) return response(400);

    try {
      // An atomic insert protects the first submission, even across workers.
      await store.createEntity({
        partitionKey: 'android',
        rowKey: createHash('sha256').update(contact.email).digest('hex'),
        ...contact,
        registeredAt: new Date(now).toISOString(),
        status: 'registered',
      });
    } catch (error) {
      if (!isDuplicate(error)) return response(503);
    }
    return response(204);
  };
}

function isDuplicate(error: unknown): boolean {
  if (!(error instanceof RestError) || error.statusCode !== 409) return false;
  if (error.code === 'EntityAlreadyExists') return true;
  const { details } = error;
  if (!details || typeof details !== 'object') return false;
  if ('errorCode' in details)
    return details.errorCode === 'EntityAlreadyExists';

  // The Tables client decodes a JSON conflict under details.odataError.
  if (!('odataError' in details)) return false;
  const { odataError } = details;
  return (
    typeof odataError === 'object' &&
    odataError !== null &&
    'code' in odataError &&
    odataError.code === 'EntityAlreadyExists'
  );
}
