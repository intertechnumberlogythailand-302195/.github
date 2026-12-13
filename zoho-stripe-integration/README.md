# Zoho CRM + Stripe Checkout

This Node.js/Express starter creates Stripe-hosted Checkout sessions for an allowlisted one-time or recurring product, verifies Stripe webhooks, and synchronizes order/subscription status to Zoho CRM custom modules.

It does not collect card data, move funds outside Stripe, or provide a production deployment configuration. No real credentials or account-specific data belong in this repository.

## Requirements

- Node.js 20 or newer
- A Stripe account with test-mode Prices and a webhook endpoint
- A Zoho CRM OAuth client and refresh token with the minimum required module scopes
- Two Zoho CRM custom modules: one for orders and one for webhook event records

## Setup

1. Copy `.env.example` to `.env` and set values locally. Keep `.env` out of source control.
2. Set `APP_BASE_URL` to the public HTTPS origin used by the app. Local HTTP is suitable only for development.
3. Configure `STRIPE_PRICE_AI_PREMIUM_MONTHLY` with a recurring Price ID and `STRIPE_PRICE_ONE_TIME` with a one-time Price ID.
4. Create the Zoho CRM custom modules and fields listed below. Set each module/field API name in `.env`; display labels are not necessarily API names.
5. Grant the Zoho OAuth identity access only to these modules and required fields. Choose the correct Zoho accounts/API domains for the organization's data center.
5. Set `CHECKOUT_API_TOKEN` to a high-entropy secret and require callers to send `Authorization: Bearer <token>`.
6. Install dependencies and run the test suite:

   ```sh
   npm install
   npm test
   npm start
   ```

`POST /api/checkout/sessions` expects JSON such as `{"productKey":"ai_premium_monthly"}` or `{"productKey":"one_time"}` and a unique `Idempotency-Key` header. The app chooses the Stripe Price from its server-side catalog; callers cannot submit arbitrary Price IDs or redirect URLs.

Configure Stripe to send these events to `POST /webhooks/stripe`:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`
- `checkout.session.expired`
- `invoice.paid`
- `invoice.payment_failed`
- `customer.subscription.updated`
- `customer.subscription.deleted`

The webhook endpoint requires the raw request body and a valid `Stripe-Signature`. Processing failures return a non-2xx response so Stripe can retry.

## Zoho CRM schema

Create two custom modules and mark their key fields as unique:

| Module purpose | Unique field | Other fields used |
| --- | --- | --- |
| Orders | `ZOHO_ORDER_KEY_FIELD` | Checkout session ID, subscription ID, customer ID, product key, checkout mode, payment status, subscription status, amount total, currency, latest Stripe event timestamp |
| Webhook event ledger | `ZOHO_EVENT_KEY_FIELD` | Event type, processing status, received time, processed time |

Use the configured API names, not assumed display names. If a custom module has additional mandatory fields, add an explicit mapping before using it. The app stores event IDs and processing state, not full webhook payloads.

Zoho CRM is the only persistence layer in this starter. Event records and order records must use unique fields for upsert behavior. The ledger enables retry-safe, idempotent CRM writes, but it is not a transactional queue or distributed lock. Do not add non-idempotent side effects (such as sending funds or issuing credits) without a separately designed locking/reconciliation mechanism.

## Security and production checklist

- Use test mode until webhook, retry, and CRM field mappings are verified.
- Store production Stripe and Zoho credentials in a managed secret store and inject them at runtime.
- Restrict the app's network access, OAuth scopes, and CRM module permissions; use HTTPS in production.
- Keep Stripe's webhook signing secret distinct from API credentials and rotate it using the provider's process.
- Monitor failed webhook deliveries and CRM errors; make reconciliation and replay procedures part of operations.
- Review privacy, data retention, tax, consumer-protection, and subscription-cancellation obligations before production.
- The checkout-creation endpoint requires `CHECKOUT_API_TOKEN` and applies an in-memory 30-request-per-minute rate limit. For multiple app instances or distributed deployments, use a shared authentication and rate-limiting service.
- Verify Zoho API version, data-center domains, OAuth scopes, module API names, and unique-field behavior against the target organization.

This starter is a reference implementation, not a certification of compliance or production readiness.
