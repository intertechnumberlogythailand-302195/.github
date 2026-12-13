function definedEntries(record) {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined && value !== null),
  );
}

export function createWebhookEventsRepository(zoho, config) {
  const { module, fields } = config;

  return {
    async findByEventId(eventId) {
      const record = await zoho.findRecord(module, fields.key, eventId, [fields.status]);
      return record ? { status: record[fields.status] } : null;
    },

    async upsert(event) {
      const record = definedEntries({
        Name: event.eventId,
        [fields.key]: event.eventId,
        [fields.type]: event.eventType,
        [fields.status]: event.status,
        [fields.receivedAt]: event.receivedAt,
        [fields.processedAt]: event.processedAt,
      });
      return zoho.upsertRecord(module, record, fields.key);
    },
  };
}
