function definedEntries(record) {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined && value !== null),
  );
}

export function createOrdersRepository(zoho, config) {
  const { module, fields } = config;

  return {
    async upsert(order) {
      const record = definedEntries({
        Name: order.orderId,
        [fields.key]: order.orderId,
        [fields.session]: order.stripeSessionId,
        [fields.subscription]: order.stripeSubscriptionId,
        [fields.customer]: order.stripeCustomerId,
        [fields.product]: order.productKey,
        [fields.mode]: order.mode,
        [fields.paymentStatus]: order.paymentStatus,
        [fields.subscriptionStatus]: order.subscriptionStatus,
        [fields.amount]: order.amountTotal,
        [fields.currency]: order.currency,
      });
      return zoho.upsertRecord(module, record, fields.key);
    },

    async findByStripeSubscriptionId(subscriptionId) {
      if (!subscriptionId) {
        return null;
      }
      const record = await zoho.findRecord(
        module,
        fields.subscription,
        subscriptionId,
        [fields.key],
      );
      return record?.[fields.key] ?? null;
    },
  };
}
