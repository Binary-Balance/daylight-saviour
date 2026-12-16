import assert from 'node:assert/strict';
import test from 'node:test';
import { expireRegistrations } from './expiry.ts';

const now = new Date('2026-05-01T00:00:00.000Z');
test('daily cleanup selects only expired keys and protects replacements', async () => {
  const removed: string[] = [];
  await expireRegistrations(
    {
      async *listEntities(options) {
        assert.deepEqual(options.queryOptions, {
          filter:
            "PartitionKey eq 'android' and registeredAt le '2026-03-02T00:00:00.000Z'",
          select: ['RowKey'],
        });
        for (const rowKey of ['changed', 'gone', 'expired'])
          yield { rowKey, etag: 'original' };
      },
      async deleteEntity(partition, row, options) {
        assert.equal(partition, 'android');
        assert.deepEqual(options, { etag: 'original' });
        if (row !== 'expired')
          throw Object.assign(new Error(), {
            statusCode: row === 'changed' ? 412 : 404,
          });
        removed.push(row);
      },
    },
    now,
  );
  assert.deepEqual(removed, ['expired']);
});

test('cleanup surfaces unexpected storage failures', async () => {
  await assert.rejects(
    expireRegistrations(
      {
        async *listEntities() {
          yield { rowKey: 'expired', etag: 'original' };
        },
        async deleteEntity() {
          throw new Error('unavailable');
        },
      },
      now,
    ),
    /unavailable/,
  );
});
