# Stripe Connect events in Power Automate with Zoho CRM

This guide describes a Power Automate flow for syncing Stripe Connect
`account.updated` and `person.updated` events to Zoho CRM. It is a build guide,
not a deployed flow package; Power Automate connection references and tenant
configuration must be added in your environment.

## Security and delivery

Do not point Stripe directly at an unauthenticated Power Automate HTTP trigger.
The flow does not verify Stripe's webhook signature over the raw request body.
Send events through a trusted webhook relay that validates the Stripe signature
first and authenticates its request to the flow. Configure the relay to retry
transient flow failures or retain events for replay. Keep the flow trigger URL,
Zoho OAuth client secret, and refresh token in a secret store; never put them in
the flow body, source control, or logs.

The relay should forward the original Stripe event envelope, including the
event ID and type. For Connect events, `data.object` contains the updated
account or person. The connected account ID for a person event is the event's
`account` value. No extra Stripe list request is needed to read the object
already included in the event.

## Zoho CRM modules

Create these custom modules and mark the listed external key fields as unique.
Use the API names from your Zoho organization.

| Module | Unique field | Suggested fields |
| --- | --- | --- |
| `Stripe_Connected_Accounts` | `Stripe_Account_ID` | `Charges_Enabled`, `Payouts_Enabled`, `Details_Submitted`, `Disabled_Reason`, `Currently_Due` |
| `Stripe_Persons` | `Stripe_Person_Key` | `Stripe_Account_ID`, `Stripe_Person_ID`, `Verification_Status`, `Currently_Due` |
| `Stripe_Webhook_Events` | `Stripe_Event_ID` | `Event_Type`, `Processing_Status`, `Processed_At` |

Set any mandatory Zoho `Name` field explicitly. For a person key, use a stable
composite such as `{connectedAccountId}:{personId}`. Avoid storing identity
documents or unnecessary personal data; store only the verification state
needed for operations.

## Flow outline

1. Create an automated cloud flow with the **When an HTTP request is received**
   trigger. Restrict its authentication to the relay identity where supported;
   otherwise place an authenticated gateway in front of it.
2. Use **Parse JSON** for the Stripe event envelope. Include `id`, `type`,
   `account`, and `data.object`, allowing additional properties because Stripe
   event objects vary by API version.
3. Initialize string variables for `eventId`, `eventType`,
   `connectedAccountId`, and `externalRecordKey`. Initialize the status as
   `processing`.
4. Check `Stripe_Webhook_Events` by `Stripe_Event_ID`. If the event is already
   marked `processed`, return `200` with a duplicate/ignored result and stop.
   Otherwise write or upsert a `processing` event record.
5. Add a **Switch** on `eventType`.
   - **`account.updated`**: set `connectedAccountId` from
     `data.object.id`. Map the account ID, `charges_enabled`,
     `payouts_enabled`, `details_submitted`, `requirements.disabled_reason`,
     and `requirements.currently_due`.
   - **`person.updated`**: set `connectedAccountId` from the event's `account`,
     `personId` from `data.object.id`, and the external key to
     `{connectedAccountId}:{personId}`. Map the person ID, account ID,
     `verification.status`, and the available current requirements. Do not
     persist document images or full verification payloads.
   - **Default**: mark the event `ignored` and return `200`.
6. For a recognized event, call Zoho CRM's **upsert** API for the appropriate
   module using its unique external key. This avoids separate list-then-create
   steps and reduces duplicate-record races. Use the organization's Zoho API
   data-center domain and API version. Refresh Zoho access tokens using a
   securely stored refresh token; enable secure inputs/outputs on HTTP actions.
7. Optionally notify the operations team when an account has a non-empty
   `requirements.disabled_reason` or a person has a verification status other
   than `verified`. Avoid treating `charges_enabled: false` alone as restricted:
   it can be normal during onboarding.
8. After successful CRM upsert, mark the event `processed` with a timestamp and
   return `200`. On a Zoho or processing failure, record a safe error status
   where possible and return a non-2xx response so the relay can retry. Do not
   return success before the CRM write completes.

## Validation

Test with Stripe test-mode Connect events and confirm:

- `account.updated` creates a row once, then updates the same row on replay.
- `person.updated` uses the account/person composite key and updates the same
  person row on replay.
- Restricted/pending states trigger the optional notification without storing
  sensitive document contents.
- Unknown event types are acknowledged as ignored.
- A simulated Zoho failure returns a retryable failure and a later replay
  completes successfully.
