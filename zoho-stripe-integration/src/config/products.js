const PRODUCT_DEFINITIONS = Object.freeze({
  ai_premium_monthly: {
    mode: "subscription",
    priceEnv: "STRIPE_PRICE_AI_PREMIUM_MONTHLY",
  },
  one_time: {
    mode: "payment",
    priceEnv: "STRIPE_PRICE_ONE_TIME",
  },
});

export function getProduct(productKey, env = process.env) {
  const definition = PRODUCT_DEFINITIONS[productKey];
  if (!definition) {
    const error = new Error("Unknown product");
    error.statusCode = 400;
    throw error;
  }

  const priceId = env[definition.priceEnv];
  if (!priceId || !priceId.startsWith("price_")) {
    const error = new Error("Product is not configured");
    error.statusCode = 503;
    throw error;
  }

  return { key: productKey, mode: definition.mode, priceId };
}

export function productKeys() {
  return Object.keys(PRODUCT_DEFINITIONS);
}
