import type {
  ListTableEntitiesOptions,
  TableEntityResult,
} from '@azure/data-tables';

interface ExpiryStore {
  listEntities(
    options: ListTableEntitiesOptions,
  ): AsyncIterable<TableEntityResult<object>>;
  deleteEntity(
    partitionKey: string,
    rowKey: string,
    options: { etag: string },
  ): Promise<unknown>;
}

export async function expireRegistrations(store: ExpiryStore, now: Date) {
  const cutoff = new Date(
    now.getTime() - 60 * 24 * 60 * 60 * 1000,
  ).toISOString();
  const rows = store.listEntities({
    queryOptions: {
      filter: `PartitionKey eq 'android' and registeredAt le '${cutoff}'`,
      select: ['RowKey'],
    },
  });
  for await (const row of rows) {
    if (!row.rowKey || !row.etag)
      throw new Error('Missing registration metadata');
    try {
      // A new registration can reuse an address after a withdrawal.
      await store.deleteEntity('android', row.rowKey, { etag: row.etag });
    } catch (error) {
      if (
        !(
          error instanceof Error &&
          'statusCode' in error &&
          (error.statusCode === 404 || error.statusCode === 412)
        )
      )
        throw error;
    }
  }
}
