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
