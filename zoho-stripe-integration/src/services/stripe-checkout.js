import { createHash } from "node:crypto";
import { getProduct } from "../config/products.js";

function getApplicationOrigin(value, isProduction) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("APP_BASE_URL must be a valid URL");
  }
  const isLocalHttp =
    url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(isLocalHttp && !isProduction)) {
    throw new Error("APP_BASE_URL must use HTTPS outside local development");
  }
  return url.origin;
}

function makeOrderId(idempotencyKey) {
  const digest = createHash("sha256").update(idempotencyKey).digest("hex").slice(0, 32);
  return `ord_${digest}`;
}

export function createStripeCheckoutService({ stripe, orders, env = process.env }) {
  const origin = getApplicationOrigin(env.APP_BASE_URL, env.NODE_ENV === "production");

  return {
    async createSession({ productKey, idempotencyKey }) {
      if (!/^[A-Za-z0-9._:-]{8,255}$/.test(idempotencyKey ?? "")) {
        const error = new Error("A valid Idempotency-Key header is required");
        error.statusCode = 400;
        throw error;
      }

      const product = getProduct(productKey, env);
      const orderId = makeOrderId(idempotencyKey);
      const metadata = { orderId, productKey: product.key };
      const params = {
        mode: product.mode,
        line_items: [{ price: product.priceId, quantity: 1 }],
        client_reference_id: orderId,
        metadata,
        success_url: `${origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/checkout/cancel`,
        ...(product.mode === "subscription"
          ? { subscription_data: { metadata } }
          : { payment_intent_data: { metadata } }),
      };

      const session = await stripe.checkout.sessions.create(params, { idempotencyKey });
      if (!session.id || !session.url) {
        throw new Error("Stripe did not return a Checkout session URL");
      }

      await orders.upsert({
        orderId,
        stripeSessionId: session.id,
        stripeSubscriptionId:
          typeof session.subscription === "string" ? session.subscription : session.subscription?.id,
        stripeCustomerId:
          typeof session.customer === "string" ? session.customer : session.customer?.id,
        productKey: product.key,
        mode: product.mode,
        paymentStatus: "pending",
      });

      return { id: session.id, url: session.url };
    },
  };
}
