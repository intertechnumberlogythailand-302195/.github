# Zoho CRM + Stripe Checkout

This Node.js/Express starter creates Stripe-hosted Checkout sessions for an allowlisted one-time or recurring product, onboards Express connected accounts for destination charges, verifies Stripe webhooks, and synchronizes sellers, orders, and subscription status to Zoho CRM custom modules.

It does not collect card data, move funds outside Stripe, or provide a production deployment configuration. No real credentials or account-specific data belong in this repository.

## Requirements

- Node.js 20 or newer
- A Stripe account with test-mode Prices and a webhook endpoint
- Stripe Connect enabled for the platform and the configured connected-account country
- A Zoho CRM OAuth client and refresh token with the minimum required module scopes
- Three Zoho CRM custom modules: orders, webhook event records, and Connect sellers

## Setup

1. Copy `.env.example` to `.env` and set values locally. Keep `.env` out of source control.
2. Set `APP_BASE_URL` to the public HTTPS origin used by the app. Local HTTP is suitable only for development.
3. Configure `STRIPE_PRICE_AI_PREMIUM_MONTHLY` with a recurring Price ID and `STRIPE_PRICE_ONE_TIME` with a one-time Price ID. For the stated commission basis, configure prices with VAT included in the displayed amount; this starter does not calculate tax.
4. Set `CONNECT_ACCOUNT_COUNTRY`, `CONNECT_APPLICATION_FEE_PERCENT`, and HTTPS `CONNECT_RETURN_URL`/`CONNECT_REFRESH_URL` destinations. The example uses Thailand and an 8.22% application fee; confirm Connect and the requested capabilities are enabled for the platform and country in Stripe before onboarding sellers.
5. Create the Zoho CRM custom modules and fields listed below. Set each module/field API name in `.env`; display labels are not necessarily API names.
6. Grant the Zoho OAuth identity access only to these modules and required fields. Choose the correct Zoho accounts/API domains for the organization's data center.
7. Set `CHECKOUT_API_TOKEN` to a high-entropy secret and require callers to send `Authorization: Bearer <token>`.
8. Install dependencies and run the test suite:

   ```sh
   npm install
   npm test
   npm start
   ```

`POST /api/connect/accounts/onboarding-link` expects `{"sellerId":"seller_123","email":"seller@example.com"}` and a unique `Idempotency-Key` header. It creates an Express account if needed, stores the account mapping in Zoho, and returns a single-use Stripe-hosted onboarding URL. The platform must send sellers to the configured return/refresh pages and provide an authenticated way to request a fresh onboarding link.

`POST /api/checkout/sessions` expects JSON such as `{"productKey":"ai_premium_monthly","sellerId":"seller_123"}` or `{"productKey":"one_time","sellerId":"seller_123"}` and a unique `Idempotency-Key` header. The app chooses the Stripe Price from its server-side catalog and the connected account from Zoho; callers cannot submit arbitrary Price IDs, destination accounts, or redirect URLs. Checkout is blocked until Stripe reports both `charges_enabled` and `payouts_enabled`. One-time prices use an application fee rounded to the nearest minor currency unit; subscriptions use Stripe's application-fee percentage on invoices.

Configure Stripe to send these events to `POST /webhooks/stripe`:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`
- `checkout.session.expired`
- `invoice.paid`
- `invoice.payment_failed`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `account.updated`

The webhook endpoint requires the raw request body and a valid `Stripe-Signature`. Processing failures return a non-2xx response so Stripe can retry.

## Zoho CRM schema

Create three custom modules and mark their key fields as unique:

| Module purpose | Unique field | Other fields used |
| --- | --- | --- |
| Orders | `ZOHO_ORDER_KEY_FIELD` | Checkout session ID, subscription ID, customer ID, product key, checkout mode, payment status, subscription status, amount total, currency, latest Stripe event timestamp |
| Webhook event ledger | `ZOHO_EVENT_KEY_FIELD` | Event type, processing status, received time, processed time |
| Connect sellers | `ZOHO_SELLER_KEY_FIELD` | Stripe account ID, country, email, charges enabled, payouts enabled, details submitted |

Use the configured API names, not assumed display names. If a custom module has additional mandatory fields, add an explicit mapping before using it. The app stores event IDs and processing state, not full webhook payloads.

Mark `ZOHO_SELLER_KEY_FIELD` unique and grant the Zoho OAuth identity access to the Connect sellers module. Order records also include the seller and connected-account IDs.

Zoho CRM is the only persistence layer in this starter. Event records and order records must use unique fields for upsert behavior. The ledger enables retry-safe, idempotent CRM writes, but it is not a transactional queue or distributed lock. Do not add non-idempotent side effects (such as sending funds or issuing credits) without a separately designed locking/reconciliation mechanism.

## Security and production checklist

- Use test mode until webhook, retry, and CRM field mappings are verified.
- Store production Stripe and Zoho credentials in a managed secret store and inject them at runtime.
- Restrict the app's network access, OAuth scopes, and CRM module permissions; use HTTPS in production.
- Keep Stripe's webhook signing secret distinct from API credentials and rotate it using the provider's process.
- Monitor failed webhook deliveries and CRM errors; make reconciliation and replay procedures part of operations.
- Review privacy, data retention, tax, consumer-protection, and subscription-cancellation obligations before production.
- The 8.22% application fee is applied to the Stripe Price amount. Ensure prices are configured as VAT-inclusive if the commission is meant to include VAT; confirm the fee basis and tax treatment with accounting and Stripe before live charges.
- Radar risk evaluation is applied by Stripe to eligible payments; configure and monitor Radar rules in the Stripe Dashboard. This starter does not create or alter Radar rules.
- Stripe invoices are synchronized through Billing webhooks, but this starter does not expose a standalone invoice-creation API.
- The checkout-creation endpoint requires `CHECKOUT_API_TOKEN` and applies an in-memory 30-request-per-minute rate limit. For multiple app instances or distributed deployments, use a shared authentication and rate-limiting service.
- Verify Zoho API version, data-center domains, OAuth scopes, module API names, and unique-field behavior against the target organization.

This starter is a reference implementation, not a certification of compliance or production readiness.
