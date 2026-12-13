function definedEntries(record) {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined && value !== null),
  );
}

function mapSeller(record, fields) {
  if (!record) {
    return null;
  }
  return {
    sellerId: record[fields.key],
    stripeAccountId: record[fields.account],
    country: record[fields.country],
    email: record[fields.email],
    chargesEnabled: record[fields.chargesEnabled],
    payoutsEnabled: record[fields.payoutsEnabled],
    detailsSubmitted: record[fields.detailsSubmitted],
  };
}

export function createSellersRepository(zoho, config) {
  const { module, fields } = config;

  return {
    async upsert(seller) {
      const record = definedEntries({
        Name: seller.sellerId,
        [fields.key]: seller.sellerId,
        [fields.account]: seller.stripeAccountId,
        [fields.country]: seller.country,
        [fields.email]: seller.email,
        [fields.chargesEnabled]: seller.chargesEnabled,
        [fields.payoutsEnabled]: seller.payoutsEnabled,
        [fields.detailsSubmitted]: seller.detailsSubmitted,
      });
      await zoho.upsertRecord(module, record, fields.key);
    },

    async findBySellerId(sellerId) {
      const record = await zoho.findRecord(
        module,
        fields.key,
        sellerId,
        Object.values(fields),
      );
      return mapSeller(record, fields);
    },

    async findByStripeAccountId(accountId) {
      const record = await zoho.findRecord(
        module,
        fields.account,
        accountId,
        Object.values(fields),
      );
      return mapSeller(record, fields);
    },
  };
}
