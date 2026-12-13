function validateApplicationBaseUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("APP_BASE_URL must be a valid URL");
  }
  if (url.protocol !== "https:") {
    throw new Error("APP_BASE_URL must use HTTPS for Connect");
  }
}

function getHttpsUrl(value, label) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} must be a valid URL`);
  }
  if (url.protocol !== "https:") {
    throw new Error(`${label} must use HTTPS`);
  }
  return url.toString();
}

function validateSellerId(sellerId) {
  if (!/^[A-Za-z0-9._:-]{1,100}$/.test(sellerId ?? "")) {
    const error = new Error("A valid sellerId is required");
    error.statusCode = 400;
    throw error;
  }
}

export function createStripeConnectService({ stripe, sellers, env = process.env }) {
  const country = (env.CONNECT_ACCOUNT_COUNTRY ?? "").toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) {
    throw new Error("CONNECT_ACCOUNT_COUNTRY must be a two-letter ISO country code");
  }

  const applicationFeePercent = Number(env.CONNECT_APPLICATION_FEE_PERCENT);
  if (
    !Number.isFinite(applicationFeePercent) ||
    applicationFeePercent < 0 ||
    applicationFeePercent > 100
  ) {
    throw new Error("CONNECT_APPLICATION_FEE_PERCENT must be between 0 and 100");
  }

  validateApplicationBaseUrl(env.APP_BASE_URL);
  const returnUrl = getHttpsUrl(env.CONNECT_RETURN_URL, "CONNECT_RETURN_URL");
  const refreshUrl = getHttpsUrl(env.CONNECT_REFRESH_URL, "CONNECT_REFRESH_URL");

  return {
    applicationFeePercent,

    async createOnboardingLink({ sellerId, email, idempotencyKey }) {
      validateSellerId(sellerId);
      if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        const error = new Error("A valid seller email is required");
        error.statusCode = 400;
        throw error;
      }
      if (!/^[A-Za-z0-9._:-]{8,255}$/.test(idempotencyKey ?? "")) {
        const error = new Error("A valid Idempotency-Key header is required");
        error.statusCode = 400;
        throw error;
      }

      const existing = await sellers.findBySellerId(sellerId);
      let accountId = existing?.stripeAccountId;
      if (!accountId) {
        const account = await stripe.accounts.create(
          {
            type: "express",
            country,
            email,
            capabilities: {
              card_payments: { requested: true },
              transfers: { requested: true },
            },
            metadata: { sellerId },
          },
          { idempotencyKey },
        );
        accountId = account.id;
        await sellers.upsert({
          sellerId,
          stripeAccountId: accountId,
          country,
          email,
          chargesEnabled: account.charges_enabled,
          payoutsEnabled: account.payouts_enabled,
          detailsSubmitted: account.details_submitted,
        });
      }

      const link = await stripe.accountLinks.create({
        account: accountId,
        refresh_url: refreshUrl,
        return_url: returnUrl,
        type: "account_onboarding",
      });
      return { accountId, url: link.url, expiresAt: link.expires_at };
    },

    async getSellerForCheckout(sellerId) {
      validateSellerId(sellerId);
      const seller = await sellers.findBySellerId(sellerId);
      if (!seller?.stripeAccountId) {
        const error = new Error("Seller has not started Stripe onboarding");
        error.statusCode = 409;
        throw error;
      }
      if (!seller.chargesEnabled || !seller.payoutsEnabled) {
        const error = new Error("Seller is not enabled to accept payments and payouts");
        error.statusCode = 409;
        throw error;
      }
      return seller;
    },
  };
}
