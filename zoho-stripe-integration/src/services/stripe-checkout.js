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

export function createStripeCheckoutService({
  stripe,
  orders,
  connectService,
  env = process.env,
}) {
  const origin = getApplicationOrigin(env.APP_BASE_URL, env.NODE_ENV === "production");

  return {
    async createSession({ productKey, sellerId, idempotencyKey }) {
      if (!/^[A-Za-z0-9._:-]{8,255}$/.test(idempotencyKey ?? "")) {
        const error = new Error("A valid Idempotency-Key header is required");
        error.statusCode = 400;
        throw error;
      }

      const product = getProduct(productKey, env);
      const seller = connectService
        ? await connectService.getSellerForCheckout(sellerId)
        : null;
      const orderId = makeOrderId(idempotencyKey);
      const metadata = {
        orderId,
        productKey: product.key,
        ...(seller
          ? {
              sellerId: seller.sellerId,
              connectedAccountId: seller.stripeAccountId,
            }
          : {}),
      };
      const connectedPaymentData = seller
        ? product.mode === "subscription"
          ? {
              subscription_data: {
                metadata,
                application_fee_percent: connectService.applicationFeePercent,
                transfer_data: { destination: seller.stripeAccountId },
              },
            }
          : {
              payment_intent_data: {
                metadata,
                application_fee_amount: await getApplicationFeeAmount(
                  stripe,
                  product.priceId,
                  connectService.applicationFeePercent,
                ),
                transfer_data: { destination: seller.stripeAccountId },
              },
            }
        : product.mode === "subscription"
          ? { subscription_data: { metadata } }
          : { payment_intent_data: { metadata } };
      const params = {
        mode: product.mode,
        line_items: [{ price: product.priceId, quantity: 1 }],
        client_reference_id: orderId,
        metadata,
        success_url: `${origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/checkout/cancel`,
        ...connectedPaymentData,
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
        sellerId: seller?.sellerId,
        stripeAccountId: seller?.stripeAccountId,
        paymentStatus: "pending",
      });

      return { id: session.id, url: session.url };
    },
  };
}

async function getApplicationFeeAmount(stripe, priceId, applicationFeePercent) {
  const price = await stripe.prices.retrieve(priceId);
  if (!Number.isSafeInteger(price.unit_amount) || price.unit_amount < 0) {
    throw new Error("Connected one-time payments require a fixed-amount Stripe Price");
  }
  return Math.round((price.unit_amount * applicationFeePercent) / 100);
}
