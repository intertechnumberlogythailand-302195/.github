import test from "node:test";
import assert from "node:assert/strict";
import { createPaymentStatusService } from "../src/services/payment-status.js";

test("processes a Stripe event once and ignores a completed duplicate", async () => {
  const eventRecords = new Map();
  const orders = [];
  const service = createPaymentStatusService({
    orders: {
      findByStripeSubscriptionId: async () => null,
      upsert: async (order) => orders.push(order),
    },
    webhookEvents: {
      findByEventId: async (id) => eventRecords.get(id) ?? null,
      upsert: async (event) => {
        eventRecords.set(event.eventId, { status: event.status });
      },
    },
    clock: () => new Date("2026-12-13T00:00:00.000Z"),
  });
  const event = {
    id: "evt_idempotent",
    type: "checkout.session.completed",
    created: 1_797_120_000,
    data: {
      object: {
        id: "cs_test_idempotent",
        client_reference_id: "ord_test_1",
        mode: "payment",
        payment_status: "paid",
        metadata: { productKey: "one_time" },
      },
    },
  };

  const first = await service.process(event);
  const second = await service.process(event);

  assert.deepEqual(first, { duplicate: false, processed: true });
  assert.deepEqual(second, { duplicate: true, processed: false });
  assert.equal(orders.length, 1);
  assert.equal(orders[0].paymentStatus, "paid");
  assert.equal(eventRecords.get(event.id).status, "processed");
});

test("allows a failed event to be retried", async () => {
  const eventRecords = new Map();
  let orderCalls = 0;
  const service = createPaymentStatusService({
    orders: {
      findByStripeSubscriptionId: async () => null,
      upsert: async () => {
        orderCalls += 1;
        if (orderCalls === 1) throw new Error("temporary CRM failure");
      },
    },
    webhookEvents: {
      findByEventId: async (id) => eventRecords.get(id) ?? null,
      upsert: async (event) => {
        eventRecords.set(event.eventId, { status: event.status });
      },
    },
  });
  const event = {
    id: "evt_retry",
    type: "checkout.session.expired",
    created: 1_797_120_000,
    data: { object: { id: "cs_retry", client_reference_id: "ord_retry" } },
  };

  await assert.rejects(service.process(event), /temporary CRM failure/);
  const retryResult = await service.process(event);

  assert.deepEqual(retryResult, { duplicate: false, processed: true });
  assert.equal(orderCalls, 2);
  assert.equal(eventRecords.get(event.id).status, "processed");
});

test("does not overwrite a newer order state with an older webhook", async () => {
  const eventRecords = new Map();
  let latestCreated = 0;
  let latestStatus;
  let upsertCalls = 0;
  const orders = {
    findByStripeSubscriptionId: async () => "ord_sequence",
    upsertIfNewer: async (order) => {
      if (order.lastEventCreated > latestCreated) {
        latestCreated = order.lastEventCreated;
        latestStatus = order.paymentStatus ?? order.subscriptionStatus;
        upsertCalls += 1;
      }
    },
  };
  const service = createPaymentStatusService({
    orders,
    webhookEvents: {
      findByEventId: async (id) => eventRecords.get(id) ?? null,
      upsert: async (event) => {
        eventRecords.set(event.eventId, { status: event.status });
      },
    },
  });

  await service.process({
    id: "evt_newer",
    type: "invoice.paid",
    created: 1_797_120_200,
    data: { object: { subscription: "sub_1", amount_paid: 1000, currency: "usd" } },
  });
  await service.process({
    id: "evt_older",
    type: "invoice.payment_failed",
    created: 1_797_120_100,
    data: { object: { subscription: "sub_1", amount_due: 1000, currency: "usd" } },
  });

  assert.equal(upsertCalls, 1);
  assert.equal(latestStatus, "paid");
});

test("syncs connected-account capability changes from account.updated", async () => {
  const eventRecords = new Map();
  const sellers = [];
  const service = createPaymentStatusService({
    orders: { findByStripeSubscriptionId: async () => null },
    sellers: {
      findByStripeAccountId: async () => null,
      upsert: async (seller) => sellers.push(seller),
    },
    webhookEvents: {
      findByEventId: async (id) => eventRecords.get(id) ?? null,
      upsert: async (event) => {
        eventRecords.set(event.eventId, { status: event.status });
      },
    },
  });

  const result = await service.process({
    id: "evt_account_update",
    type: "account.updated",
    created: 1_797_120_000,
    data: {
      object: {
        id: "acct_test_seller",
        country: "TH",
        email: "seller@example.test",
        charges_enabled: true,
        payouts_enabled: true,
        details_submitted: true,
        metadata: { sellerId: "seller_123" },
      },
    },
  });

  assert.deepEqual(result, { duplicate: false, processed: true });
  assert.equal(sellers[0].stripeAccountId, "acct_test_seller");
  assert.equal(sellers[0].chargesEnabled, true);
  assert.equal(sellers[0].payoutsEnabled, true);
});
