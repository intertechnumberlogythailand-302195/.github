import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createStripeCheckoutService } from "../src/services/stripe-checkout.js";
import { createStripeConnectService } from "../src/services/stripe-connect.js";

const env = {
  APP_BASE_URL: "https://shop.example.test",
  CONNECT_ACCOUNT_COUNTRY: "TH",
  CONNECT_APPLICATION_FEE_PERCENT: "8.22",
  CONNECT_RETURN_URL: "https://shop.example.test/connect/return",
  CONNECT_REFRESH_URL: "https://shop.example.test/connect/refresh",
};

test("creates an Express account, stores it, and returns a hosted onboarding link", async () => {
  const savedSellers = [];
  let accountRequest;
  let linkRequest;
  const sellers = {
    findBySellerId: async () => null,
    upsert: async (seller) => savedSellers.push(seller),
  };
  const service = createStripeConnectService({
    stripe: {
      accounts: {
        create: async (params, options) => {
          accountRequest = { params, options };
          return {
            id: "acct_test_seller",
            charges_enabled: false,
            payouts_enabled: false,
            details_submitted: false,
          };
        },
      },
      accountLinks: {
        create: async (params) => {
          linkRequest = params;
          return { url: "https://connect.stripe.test/onboard", expires_at: 123 };
        },
      },
    },
    sellers,
    env,
  });

  const result = await service.createOnboardingLink({
    sellerId: "seller_123",
    email: "seller@example.test",
    idempotencyKey: "seller-onboarding-123",
  });

  assert.equal(accountRequest.params.type, "express");
  assert.equal(accountRequest.params.country, "TH");
  assert.equal(accountRequest.params.capabilities.transfers.requested, true);
  assert.equal(accountRequest.params.metadata.sellerId, "seller_123");
  assert.equal(accountRequest.options.idempotencyKey, "seller-onboarding-123");
  assert.equal(linkRequest.account, "acct_test_seller");
  assert.equal(savedSellers[0].stripeAccountId, "acct_test_seller");
  assert.deepEqual(result, {
    accountId: "acct_test_seller",
    url: "https://connect.stripe.test/onboard",
    expiresAt: 123,
  });
});

test("does not create a checkout for a seller whose charges or payouts are disabled", async () => {
  const service = createStripeConnectService({
    stripe: {},
    sellers: {
      findBySellerId: async () => ({
        sellerId: "seller_123",
        stripeAccountId: "acct_test_seller",
        chargesEnabled: true,
        payoutsEnabled: false,
      }),
    },
    env,
  });

  await assert.rejects(
    service.getSellerForCheckout("seller_123"),
    { statusCode: 409 },
  );
});

test("creates a destination charge with the configured commission on a one-time price", async () => {
  let checkoutParams;
  let savedOrder;
  const checkoutService = createStripeCheckoutService({
    stripe: {
      prices: { retrieve: async () => ({ unit_amount: 10_000 }) },
      checkout: {
        sessions: {
          create: async (params) => {
            checkoutParams = params;
            return { id: "cs_test_marketplace", url: "https://checkout.stripe.test/session" };
          },
        },
      },
    },
    orders: { upsert: async (order) => { savedOrder = order; } },
    connectService: {
      applicationFeePercent: 8.22,
      getSellerForCheckout: async () => ({
        sellerId: "seller_123",
        stripeAccountId: "acct_test_seller",
      }),
    },
    env: { ...env, STRIPE_PRICE_ONE_TIME: "price_one_time" },
  });

  await checkoutService.createSession({
    productKey: "one_time",
    sellerId: "seller_123",
    idempotencyKey: "marketplace-order-123",
  });

  assert.equal(checkoutParams.payment_intent_data.application_fee_amount, 822);
  assert.equal(
    checkoutParams.payment_intent_data.transfer_data.destination,
    "acct_test_seller",
  );
  assert.equal(checkoutParams.metadata.sellerId, "seller_123");
  assert.equal(savedOrder.stripeAccountId, "acct_test_seller");
});

test("applies the configured fee percentage to connected-account subscriptions", async () => {
  let checkoutParams;
  const checkoutService = createStripeCheckoutService({
    stripe: {
      checkout: {
        sessions: {
          create: async (params) => {
            checkoutParams = params;
            return { id: "cs_test_subscription", url: "https://checkout.stripe.test/session" };
          },
        },
      },
    },
    orders: { upsert: async () => {} },
    connectService: {
      applicationFeePercent: 8.22,
      getSellerForCheckout: async () => ({
        sellerId: "seller_123",
        stripeAccountId: "acct_test_seller",
      }),
    },
    env: { ...env, STRIPE_PRICE_AI_PREMIUM_MONTHLY: "price_monthly" },
  });

  await checkoutService.createSession({
    productKey: "ai_premium_monthly",
    sellerId: "seller_123",
    idempotencyKey: "marketplace-subscription-123",
  });

  assert.equal(checkoutParams.subscription_data.application_fee_percent, 8.22);
  assert.equal(
    checkoutParams.subscription_data.transfer_data.destination,
    "acct_test_seller",
  );
  assert.equal(checkoutParams.subscription_data.metadata.connectedAccountId, "acct_test_seller");
});

test("requires authentication for Connect onboarding link creation", async () => {
  const app = createApp({
    stripe: { webhooks: { constructEvent: () => ({}) } },
    webhookSecret: "whsec_test",
    checkoutService: { createSession: async () => ({}) },
    paymentStatusService: { process: async () => ({}) },
    connectService: {
      createOnboardingLink: async () => ({
        accountId: "acct_test_seller",
        url: "https://connect.stripe.test/onboard",
      }),
    },
    checkoutApiToken: "checkout-secret",
  });

  const unauthorized = await request(app)
    .post("/api/connect/accounts/onboarding-link")
    .send({ sellerId: "seller_123", email: "seller@example.test" });
  const authorized = await request(app)
    .post("/api/connect/accounts/onboarding-link")
    .set("Authorization", "Bearer checkout-secret")
    .set("Idempotency-Key", "seller-onboarding-123")
    .send({ sellerId: "seller_123", email: "seller@example.test" });

  assert.equal(unauthorized.status, 401);
  assert.equal(authorized.status, 201);
});
