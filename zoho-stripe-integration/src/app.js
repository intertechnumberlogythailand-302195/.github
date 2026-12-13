import "dotenv/config";
import express from "express";
import { timingSafeEqual } from "node:crypto";
import Stripe from "stripe";
import { pathToFileURL } from "node:url";
import { createOrdersRepository } from "./repositories/orders.js";
import { createWebhookEventsRepository } from "./repositories/webhook-events.js";
import { createSellersRepository } from "./repositories/sellers.js";
import { createConnectRouter } from "./routes/connect.js";
import { createCheckoutRouter } from "./routes/checkout.js";
import { createWebhookRouter } from "./routes/webhooks.js";
import { createPaymentStatusService } from "./services/payment-status.js";
import { createStripeCheckoutService } from "./services/stripe-checkout.js";
import { createStripeConnectService } from "./services/stripe-connect.js";
import { ZohoCrmClient } from "./services/zoho-crm.js";
import { getZohoConfig } from "./config/zoho.js";

function createCheckoutProtection({ apiToken, rateLimit }) {
  if (!apiToken) {
    return null;
  }

  const attempts = new Map();
  const limit = rateLimit?.limit ?? 30;
  const windowMs = rateLimit?.windowMs ?? 60_000;

  return (req, res, next) => {
    const header = req.get("Authorization");
    const supplied = header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
    const suppliedBuffer = Buffer.from(supplied);
    const tokenBuffer = Buffer.from(apiToken);
    if (
      suppliedBuffer.length !== tokenBuffer.length ||
      !timingSafeEqual(suppliedBuffer, tokenBuffer)
    ) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const now = Date.now();
    const key = req.ip || "unknown";
    const current = attempts.get(key);
    const active = current && now - current.startedAt < windowMs
      ? current
      : { startedAt: now, count: 0 };
    active.count += 1;
    attempts.set(key, active);
    if (active.count > limit) {
      res.set("Retry-After", String(Math.ceil(windowMs / 1000)));
      return res.status(429).json({ error: "Too many API requests" });
    }
    return next();
  };
}

export function createApp({
  stripe,
  webhookSecret,
  checkoutService,
  paymentStatusService,
  connectService,
  checkoutApiToken,
  checkoutRateLimit,
}) {
  if (!stripe || !webhookSecret || !checkoutService || !paymentStatusService) {
    throw new Error("App dependencies are required");
  }

  const app = express();
  app.disable("x-powered-by");
  app.get("/healthz", (_req, res) => res.status(200).json({ status: "ok" }));

  app.use(
    "/webhooks/stripe",
    createWebhookRouter({ stripe, webhookSecret, paymentStatusService }),
  );
  app.use(express.json({ limit: "32kb" }));
  const checkoutProtection = createCheckoutProtection({
    apiToken: checkoutApiToken,
    rateLimit: checkoutRateLimit,
  });
  if (checkoutProtection) {
    app.use(["/api/checkout", "/api/connect"], checkoutProtection);
  }
  if (connectService) {
    app.use("/api/connect", createConnectRouter(connectService));
  }
  app.use("/api/checkout", createCheckoutRouter(checkoutService));

  app.use((_req, res) => res.status(404).json({ error: "Not found" }));
  app.use((error, _req, res, _next) => {
    if (error.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Invalid JSON" });
    }
    if (error.type === "entity.too.large") {
      return res.status(413).json({ error: "Payload too large" });
    }
    console.error("Unhandled request error", error.name);
    return res.status(500).json({ error: "Internal server error" });
  });
  return app;
}

export function createConfiguredApp(env = process.env) {
  const required = [
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "APP_BASE_URL",
    "CHECKOUT_API_TOKEN",
  ];
  const missing = required.filter((key) => !env[key]);
  if (missing.length) {
    throw new Error(`Missing configuration: ${missing.join(", ")}`);
  }

  const zohoConfig = getZohoConfig(env);
  const zoho = new ZohoCrmClient(zohoConfig);
  const stripe = new Stripe(env.STRIPE_SECRET_KEY);
  const orders = createOrdersRepository(zoho, {
    module: zohoConfig.ordersModule,
    fields: zohoConfig.orderFields,
  });
  const webhookEvents = createWebhookEventsRepository(zoho, {
    module: zohoConfig.webhookEventsModule,
    fields: zohoConfig.eventFields,
  });
  const sellers = createSellersRepository(zoho, {
    module: zohoConfig.sellersModule,
    fields: zohoConfig.sellerFields,
  });
  const connectService = createStripeConnectService({ stripe, sellers, env });
  const checkoutService = createStripeCheckoutService({
    stripe,
    orders,
    connectService,
    env,
  });
  const paymentStatusService = createPaymentStatusService({
    orders,
    webhookEvents,
    sellers,
  });

  return createApp({
    stripe,
    webhookSecret: env.STRIPE_WEBHOOK_SECRET,
    checkoutService,
    paymentStatusService,
    connectService,
    checkoutApiToken: env.CHECKOUT_API_TOKEN,
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = createConfiguredApp();
  const port = Number(process.env.PORT ?? 3000);
  const server = app.listen(port, () => {
    console.log(`Zoho Stripe integration listening on port ${port}`);
  });

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      server.close((error) => {
        if (error) {
          console.error("Failed to close server", error.name);
          process.exitCode = 1;
        }
      });
    });
  }
}
