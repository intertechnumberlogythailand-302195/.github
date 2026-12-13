import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createStripeCheckoutService } from "../src/services/stripe-checkout.js";

const env = {
  APP_BASE_URL: "https://shop.example.test",
  NODE_ENV: "test",
  STRIPE_PRICE_AI_PREMIUM_MONTHLY: "price_monthly",
  STRIPE_PRICE_ONE_TIME: "price_one_time",
};

function makeApp(checkoutService) {
  return createApp({
    stripe: { webhooks: { constructEvent: () => ({}) } },
    webhookSecret: "whsec_test",
    checkoutService,
    paymentStatusService: { process: async () => ({ processed: true }) },
  });
}

test("creates a subscription Checkout session from the server-side catalog", async () => {
  let stripeRequest;
  let savedOrder;
  const stripe = {
    checkout: {
      sessions: {
        create: async (params, options) => {
          stripeRequest = { params, options };
          return { id: "cs_test_123", url: "https://checkout.stripe.test/session" };
        },
      },
    },
  };
  const checkoutService = createStripeCheckoutService({
    stripe,
    orders: { upsert: async (order) => { savedOrder = order; } },
    env,
  });

  const response = await request(makeApp(checkoutService))
    .post("/api/checkout/sessions")
    .set("Idempotency-Key", "order-attempt-0001")
    .send({ productKey: "ai_premium_monthly" });

  assert.equal(response.status, 201);
  assert.equal(response.body.id, "cs_test_123");
  assert.equal(stripeRequest.params.mode, "subscription");
  assert.equal(stripeRequest.params.line_items[0].price, "price_monthly");
  assert.equal(stripeRequest.options.idempotencyKey, "order-attempt-0001");
  assert.equal(
    stripeRequest.params.subscription_data.metadata.orderId,
    savedOrder.orderId,
  );
  assert.equal(savedOrder.mode, "subscription");
});

test("rejects unknown products and missing idempotency keys", async () => {
  let stripeCalls = 0;
  const stripe = {
    checkout: {
      sessions: {
        create: async () => {
          stripeCalls += 1;
          return { id: "cs_test", url: "https://checkout.stripe.test/session" };
        },
      },
    },
  };
  const checkoutService = createStripeCheckoutService({
    stripe,
    orders: { upsert: async () => {} },
    env,
  });
  const app = makeApp(checkoutService);

  const missingKey = await request(app)
    .post("/api/checkout/sessions")
    .send({ productKey: "one_time" });
  const unknownProduct = await request(app)
    .post("/api/checkout/sessions")
    .set("Idempotency-Key", "order-attempt-0002")
    .send({ productKey: "arbitrary_price" });

  assert.equal(missingKey.status, 400);
  assert.equal(unknownProduct.status, 400);
  assert.equal(stripeCalls, 0);
});

test("uses a configured one-time product in payment mode", async () => {
  let params;
  const checkoutService = createStripeCheckoutService({
    stripe: {
      checkout: {
        sessions: {
          create: async (requestParams) => {
            params = requestParams;
            return { id: "cs_test_one_time", url: "https://checkout.stripe.test/session" };
          },
        },
      },
    },
    orders: { upsert: async () => {} },
    env,
  });

  await checkoutService.createSession({
    productKey: "one_time",
    idempotencyKey: "order-attempt-0003",
  });
  assert.equal(params.mode, "payment");
  assert.equal(params.line_items[0].price, "price_one_time");
});

test("requires a bearer token for Checkout creation when configured", async () => {
  let calls = 0;
  const app = createApp({
    stripe: { webhooks: { constructEvent: () => ({}) } },
    webhookSecret: "whsec_test",
    checkoutApiToken: "checkout-secret",
    checkoutService: {
      createSession: async () => {
        calls += 1;
        return { id: "cs_test", url: "https://checkout.stripe.test/session" };
      },
    },
    paymentStatusService: { process: async () => ({ processed: true }) },
  });

  const unauthorized = await request(app)
    .post("/api/checkout/sessions")
    .send({ productKey: "one_time" });
  const authorized = await request(app)
    .post("/api/checkout/sessions")
    .set("Authorization", "Bearer checkout-secret")
    .send({ productKey: "one_time" });

  assert.equal(unauthorized.status, 401);
  assert.equal(authorized.status, 201);
  assert.equal(calls, 1);
});

test("rate limits repeated authorized Checkout creation", async () => {
  const app = createApp({
    stripe: { webhooks: { constructEvent: () => ({}) } },
    webhookSecret: "whsec_test",
    checkoutApiToken: "checkout-secret",
    checkoutRateLimit: { limit: 1, windowMs: 60_000 },
    checkoutService: {
      createSession: async () => ({
        id: "cs_test",
        url: "https://checkout.stripe.test/session",
      }),
    },
    paymentStatusService: { process: async () => ({ processed: true }) },
  });

  const first = await request(app)
    .post("/api/checkout/sessions")
    .set("Authorization", "Bearer checkout-secret")
    .send({ productKey: "one_time" });
  const second = await request(app)
    .post("/api/checkout/sessions")
    .set("Authorization", "Bearer checkout-secret")
    .send({ productKey: "one_time" });

  assert.equal(first.status, 201);
  assert.equal(second.status, 429);
  assert.ok(second.headers["retry-after"]);
});
