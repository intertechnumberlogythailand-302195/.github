# AGENT365 Platform Architecture

**Status:** Proposed reference architecture
**Last reviewed:** 2026-12-13

This document turns the requested component list into a starting architecture and production-readiness checklist. It is not evidence that these services are deployed, configured, licensed, or production-ready. Confirm the assumptions and decisions below with the system owners before implementation.

## Goals and scope

The proposed platform connects Microsoft Teams, Dataverse, Stripe, automation workflows, and AI model providers through a multi-tenant application. It runs application services on Google Cloud Run, uses Terraform for infrastructure, and supports controlled CI/CD, monitoring, and recovery.

This document does not define tenant-specific credentials, production identifiers, data-retention periods, service tiers, or regulatory approvals. Do not commit credentials, customer records, bank details, OAuth tokens, or unredacted logs to this repository.

## Proposed architecture

```mermaid
flowchart LR
    User[Users and operators] --> Teams[Microsoft Teams]
    Teams --> LB[Global HTTPS Load Balancer]
    Client[Approved clients] --> LB
    LB --> API[Cloud Run API]
    API --> Agent[Agent365 orchestration]
    Agent --> Policy[Policy and approval controls]
    Policy --> DV[Dataverse Web API OData v4]
    Policy --> Stripe[Stripe OAuth and API]
    Policy --> Models[Model provider adapter]
    Models --> OpenAI[OpenAI]
    Models --> Grok[Grok]
    Agent --> Make[Make.com workflows]
    Scheduler[Cloud Scheduler] --> Jobs[Cloud Run jobs]
    Jobs --> Agent

    API --> Secrets[Secret Manager]
    Agent --> Secrets
    API --> Logs[Centralized logs, metrics, and alerts]
    Agent --> Logs
    Jobs --> Logs

    GitHub[GitHub Actions] --> Build[Cloud Build]
    Build --> Registry[Artifact Registry]
    Registry --> API
    Registry --> Jobs
    Terraform[Terraform] --> Infra[Cloud infrastructure]
    Infra --> LB
    Infra --> API
    Infra --> Jobs
```

### Component responsibilities

| Component | Responsibility and boundary |
| --- | --- |
| Global HTTPS Load Balancer | TLS termination, routing, and approved edge protections. It is not an authorization boundary by itself. |
| Cloud Run API | Authenticated application endpoints, input validation, tenant-context enforcement, and request correlation. |
| Agent365 orchestration | Coordinates bounded workflows and approved tools. The exact product/runtime meant by “AGENT365” must be confirmed. |
| Dataverse | System of record where selected business data belongs. Access through the approved Dataverse Web API/OData v4 contracts. |
| Stripe OAuth/API | Delegated Stripe account access and approved Stripe operations. OAuth callback and webhooks are separate flows and must each be validated. |
| Model provider adapter | A controlled interface to OpenAI and Grok, with provider-specific configuration, data minimization, and error handling. |
| Make.com and Teams | External workflow and user-interaction integrations. Treat callbacks and incoming content as untrusted input. |
| Cloud Scheduler and Cloud Run jobs | Scheduled, bounded background work with retry limits, idempotency, and observable outcomes. |
| Secret Manager | Storage and access control for application credentials. User-specific OAuth tokens may require a dedicated encrypted data store and lifecycle policy rather than a single shared secret. |
| Artifact Registry | Storage of versioned container images promoted between environments. |
| Terraform | Reviewable, repeatable provisioning of infrastructure with protected state and controlled applies. |
| GitHub Actions and Cloud Build | Source validation, image build, provenance/scan gates, and controlled deployment. Use short-lived federated identity rather than long-lived cloud keys. |

## Trust boundaries and data flow

1. A user or approved integration calls the public HTTPS endpoint. The application authenticates the caller and derives tenant context from a verified identity; it must not trust a tenant ID supplied only in request data.
2. The API validates the request, applies authorization and tenant-scoped policy, and records a correlation ID. Sensitive payloads should be minimized before they enter logs or model prompts.
3. The orchestrator calls only explicitly allowlisted tools. Any tool that changes customer, billing, payout, or other financial state requires appropriate authorization and, where the risk warrants it, human confirmation.
4. Dataverse operations use tenant-aware authorization and documented OData contracts. Stripe operations use the connected account context and scopes granted through OAuth.
5. Model and workflow providers receive only the fields required for the task. Their retention, regional processing, training-use, and contractual settings must be approved before production data is sent.
6. Scheduled and webhook-driven work is idempotent. Persist enough event or job state to detect duplicate delivery, retry safely, and support reconciliation.

## Security and reliability controls

### Identity, OAuth, and tenancy

- Require authenticated identities for user-facing and service-to-service routes; use least-privilege roles and short-lived credentials.
- For Stripe OAuth, validate the callback `state`, use exact registered redirect URIs, protect authorization codes and tokens, request only required scopes, and support token revocation and reconnection.
- Validate webhook signatures using the provider's documented method. Do not treat a webhook URL or load-balancer route as proof of authenticity.
- Resolve tenant ownership on the server and enforce it on every data read, write, cache key, background job, and audit event.
- Define tenant onboarding, isolation, offboarding, data export/deletion, and credential-rotation procedures before accepting multiple tenants.

### AI and tool execution

- Keep model providers behind a policy-enforcing adapter; use explicit provider allowlists, timeouts, quotas, and fallback behavior.
- Treat prompts, retrieved documents, emails, and webhook payloads as untrusted data. Do not let their contents change tool permissions or bypass policy.
- Restrict tools by tenant, user, action, and data scope. Require confirmation for irreversible or financial actions.
- Define what data may be sent to each model provider and how prompts, responses, and provider errors are retained.
- Record model/provider version and decision metadata needed for audit, without logging secrets or unnecessary personal data.

### Data contracts

- Keep the Dataverse EDMX/OpenAPI representation aligned with the actual OData v4 service metadata and supported API version.
- Generate or validate client contracts in CI; review schema changes for breaking changes before deployment.
- Use explicit pagination, filtering, concurrency, and error-handling behavior for OData calls.
- Do not assume that a generated EDMX or OpenAPI document describes authorization rules; enforce those separately.

### Operations and resilience

- Use bounded retries with exponential backoff and jitter; send exhausted jobs to a visible failure/reconciliation path.
- Define health and readiness checks that verify application dependencies without exposing sensitive data.
- Alert on elevated error rates, latency, queue age, failed scheduled runs, OAuth failures, webhook signature failures, and provider quota limits.
- Use structured logs with correlation IDs and tenant-safe identifiers. Redact tokens, secrets, financial details, and sensitive payloads.
- Define backup, recovery objectives, restore tests, regional failure behavior, and incident ownership.

## CI/CD and infrastructure lifecycle

1. **Pull request validation:** formatting, unit/integration tests, static analysis, dependency and container scans, and Terraform format/validate/plan checks.
2. **Build:** build immutable container images and attach version/provenance information; publish approved images to Artifact Registry.
3. **Deploy to non-production:** use federated identity, environment-specific configuration, smoke tests, and synthetic integration checks.
4. **Promote to production:** require designated approval, a reviewed plan, successful non-production gates, and a documented change record.
5. **Observe and recover:** monitor rollout health, stop or roll back on defined thresholds, and verify recovery with health checks and a post-deployment review.

Separate development, test/staging, and production projects or equivalent isolation boundaries. Protect Terraform state with access controls, encryption, versioning, and locking appropriate to the chosen backend. Never store production secrets in source control, build logs, Terraform outputs, or unprotected state.

## Production-readiness checklist

### Architecture and ownership

- [ ] Confirm what “AGENT365” refers to, the chosen runtime, service owners, and support/on-call rotation.
- [ ] Approve a system context/data-flow diagram and document all external processors and regions.
- [ ] Decide where durable workflow, idempotency, and tenant configuration state will live.
- [ ] Define service objectives, capacity assumptions, cost limits, and ownership for every dependency.

### Security and compliance

- [ ] Complete threat modeling, privacy/data classification, and required legal/compliance reviews.
- [ ] Define tenant isolation tests and verify cross-tenant access is denied across APIs, jobs, caches, and logs.
- [ ] Approve OAuth scopes, callback routes, token storage, rotation, revocation, and webhook verification.
- [ ] Establish model-provider data policies, tool allowlists, human approval points, and abuse controls.
- [ ] Verify least-privilege IAM, secret access, network egress, TLS, vulnerability scanning, and audit logging.
- [ ] Review licensing and regulatory obligations before enabling money movement or payout workflows.

### Engineering and deployment

- [ ] Maintain unit, integration, contract, authorization, idempotency, and failure-path tests.
- [ ] Validate Dataverse EDMX/OpenAPI changes against the target OData v4 environment.
- [ ] Pin dependencies and base images; scan and retain build artifacts and provenance.
- [ ] Use protected environments, federated deployment identity, reviewed Terraform plans, and approval gates.
- [ ] Verify environment separation and ensure production data/secrets are not copied into lower environments.
- [ ] Test safe rollback, forward-fix procedures, schema compatibility, and deployment health thresholds.

### Operations and recovery

- [ ] Define dashboards, alerts, runbooks, escalation paths, and audit-log access.
- [ ] Test rate limiting, provider outage behavior, retry exhaustion, duplicate events, and reconciliation.
- [ ] Define backup/restore procedures and recovery time/point objectives; perform restore exercises.
- [ ] Review quotas, costs, retention, deletion, and offboarding procedures.
- [ ] Complete a production go/no-go review with all owners and record accepted residual risks.

## Decisions to confirm before implementation

1. The exact Agent365 service and whether the agent runtime is hosted on Cloud Run.
2. The system of record for tenant settings, workflow state, OAuth tokens, and audit events.
3. Whether Stripe OAuth is for Connect accounts, which actions are in scope, and which countries/markets are approved.
4. Which model providers and Make.com/Teams connectors are permitted to process which data.
5. Dataverse environment topology, API versions, schema ownership, and tenant mapping.
6. Required data residency, retention, backup, recovery, availability, and compliance controls.
7. Cloud Run ingress/egress policy, load-balancer protections, scaling limits, and operational SLOs.

## Reference documentation

- [Dataverse Web API and OData](https://learn.microsoft.com/power-apps/developer/data-platform/webapi/overview)
- [Stripe Connect OAuth reference](https://docs.stripe.com/connect/oauth-reference)
- [Stripe webhooks](https://docs.stripe.com/webhooks)
- [Cloud Run overview](https://cloud.google.com/run/docs/overview)
- [Google Cloud HTTPS Load Balancing](https://cloud.google.com/load-balancing/docs/https)
- [Google Cloud Secret Manager](https://cloud.google.com/secret-manager/docs)
- [Terraform state](https://developer.hashicorp.com/terraform/language/state)
- [GitHub Actions OIDC with Google Cloud](https://docs.github.com/actions/deployment/security-hardening-your-deployments/configuring-openid-connect-in-google-cloud-platform)
