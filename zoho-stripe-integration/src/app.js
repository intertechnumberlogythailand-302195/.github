import "dotenv/config";
import express from "express";
import Stripe from "stripe";
import { pathToFileURL } from "node:url";
import { createOrdersRepository } from "./repositories/orders.js";
import { createWebhookEventsRepository } from "./repositories/webhook-events.js";
import { createCheckoutRouter } from "./routes/checkout.js";
import { createWebhookRouter } from "./routes/webhooks.js";
import { createPaymentStatusService } from "./services/payment-status.js";
import { createStripeCheckoutService } from "./services/stripe-checkout.js";
import { ZohoCrmClient } from "./services/zoho-crm.js";
import { getZohoConfig } from "./config/zoho.js";

export function createApp({ stripe, webhookSecret, checkoutService, paymentStatusService }) {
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
  const required = ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "APP_BASE_URL"];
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
  const checkoutService = createStripeCheckoutService({ stripe, orders, env });
  const paymentStatusService = createPaymentStatusService({ orders, webhookEvents });

  return createApp({
    stripe,
    webhookSecret: env.STRIPE_WEBHOOK_SECRET,
    checkoutService,
    paymentStatusService,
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
