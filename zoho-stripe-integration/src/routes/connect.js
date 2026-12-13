import { Router } from "express";

export function createConnectRouter(connectService) {
  const router = Router();

  router.post("/accounts/onboarding-link", async (req, res) => {
    if (!req.is("application/json") || !req.body || typeof req.body !== "object") {
      return res.status(400).json({ error: "A JSON request body is required" });
    }

    try {
      const result = await connectService.createOnboardingLink({
        sellerId: req.body.sellerId,
        email: req.body.email,
        idempotencyKey: req.get("Idempotency-Key"),
      });
      return res.status(201).json(result);
    } catch (error) {
      const status = Number.isInteger(error.statusCode) ? error.statusCode : 502;
      return res.status(status).json({
        error: status < 500 ? error.message : "Unable to create Connect onboarding link",
      });
    }
  });

  return router;
}
