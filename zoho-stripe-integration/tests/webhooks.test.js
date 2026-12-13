import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../src/app.js";

function makeApp({ constructEvent, processEvent }) {
  return createApp({
    stripe: { webhooks: { constructEvent } },
    webhookSecret: "whsec_test",
    checkoutService: { createSession: async () => ({ id: "cs_test", url: "https://example.test" }) },
    paymentStatusService: { process: processEvent },
  });
}

test("returns a client error for malformed checkout JSON", async () => {
  const app = makeApp({
    constructEvent: () => ({}),
    processEvent: async () => {},
  });

  const response = await request(app)
    .post("/api/checkout/sessions")
    .set("Content-Type", "application/json")
    .send("{");

  assert.equal(response.status, 400);
  assert.deepEqual(response.body, { error: "Invalid JSON" });
});

test("verifies the raw Stripe webhook payload before processing", async () => {
  let receivedBody;
  let processedEvent;
  const event = { id: "evt_test_1", type: "checkout.session.completed" };
  const app = makeApp({
    constructEvent: (body, signature, secret) => {
      receivedBody = body;
      assert.equal(signature, "test-signature");
      assert.equal(secret, "whsec_test");
      return event;
    },
    processEvent: async (value) => {
      processedEvent = value;
      return { duplicate: false, processed: true };
    },
  });

  const response = await request(app)
    .post("/webhooks/stripe")
    .set("Stripe-Signature", "test-signature")
    .set("Content-Type", "application/json")
    .send(Buffer.from('{"id":"evt_test_1"}'));

  assert.equal(response.status, 200);
  assert.ok(Buffer.isBuffer(receivedBody));
  assert.equal(processedEvent, event);
});

test("rejects an invalid signature without invoking the processor", async () => {
  let processCalls = 0;
  const app = makeApp({
    constructEvent: () => { throw new Error("signature mismatch"); },
    processEvent: async () => { processCalls += 1; },
  });

  const response = await request(app)
    .post("/webhooks/stripe")
    .set("Stripe-Signature", "bad")
    .set("Content-Type", "application/json")
    .send(Buffer.from("{}"));

  assert.equal(response.status, 400);
  assert.equal(processCalls, 0);
});

test("returns a retryable failure when CRM processing fails", async () => {
  const app = makeApp({
    constructEvent: () => ({ id: "evt_test_2", type: "invoice.paid" }),
    processEvent: async () => { throw new Error("CRM unavailable"); },
  });

  const response = await request(app)
    .post("/webhooks/stripe")
    .set("Stripe-Signature", "valid")
    .set("Content-Type", "application/json")
    .send(Buffer.from("{}"));

  assert.equal(response.status, 500);
});
