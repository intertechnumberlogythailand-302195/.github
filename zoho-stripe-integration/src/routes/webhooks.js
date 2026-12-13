import express, { Router } from "express";

export function createWebhookRouter({ stripe, webhookSecret, paymentStatusService }) {
  const router = Router();

  router.post(
    "/",
    express.raw({ type: "application/json", limit: "1mb" }),
    async (req, res) => {
      const signature = req.get("Stripe-Signature");
      if (!signature || !Buffer.isBuffer(req.body)) {
        return res.status(400).json({ error: "Invalid Stripe webhook request" });
      }

      let event;
      try {
        event = stripe.webhooks.constructEvent(req.body, signature, webhookSecret);
      } catch {
        return res.status(400).json({ error: "Invalid Stripe webhook signature" });
      }

      try {
        const result = await paymentStatusService.process(event);
        return res.status(200).json({ received: true, ...result });
      } catch {
        return res.status(500).json({ error: "Unable to process Stripe event" });
      }
    },
  );

  return router;
}
