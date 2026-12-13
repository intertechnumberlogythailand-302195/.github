import { Router } from "express";

export function createCheckoutRouter(checkoutService) {
  const router = Router();

  router.post("/sessions", async (req, res) => {
    if (!req.is("application/json") || !req.body || typeof req.body !== "object") {
      return res.status(400).json({ error: "A JSON request body is required" });
    }

    try {
      const session = await checkoutService.createSession({
        productKey: req.body.productKey,
        sellerId: req.body.sellerId,
        idempotencyKey: req.get("Idempotency-Key"),
      });
      return res.status(201).json(session);
    } catch (error) {
      const status = Number.isInteger(error.statusCode) ? error.statusCode : 502;
      return res.status(status).json({
        error: status < 500 ? error.message : "Unable to create Checkout session",
      });
    }
  });

  return router;
}
