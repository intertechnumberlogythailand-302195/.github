# AGENT365 Unified Health Monitoring - Instatus Integration

Document Version: 1.0 (Draft)
Organization: intertechnumberlogythailand, inc.
Environment: Production / Multi-Cloud (Azure + GCP + Dataverse)
Draft date: 2026-11-05
Status Page: https://intertechnumberlogythailand.instatus.com
Page ID: `cmv6uy1h300pp1nny0ppuvau1`
MCP endpoint: `https://mcp.instatus.com/mcp`

## Verification status

This is a design snapshot supplied by the project owner. It has not been verified against the live Instatus page or production resources. Status counts, component states, endpoint health and monitoring coverage should be rechecked before public incident reporting.

## Objectives

- Detect failures in core services and dependencies.
- Publish an accurate public status page.
- Support structured health JSON for internal automation.
- Connect health signals to audit logging, workspace logging and alerting.
- Keep secrets and private identity data outside public status records.

## Architecture scope

The proposed monitoring surface includes Dataverse, Azure Functions, Azure Service Bus, Azure Key Vault, Azure Logic Apps, Google Cloud Run, Google Pub/Sub, Stripe, Instatus, GitHub Actions and Cloud Build.

This document does not establish that every component is currently deployed or monitored.

The project-provided standard describes AGENT365 Unified Health Monitoring for intertechnumberlogythailand, inc., with Instatus as the intended monitoring layer and public status page (Page ID `cmv6uy1h300pp1nny0ppuvau1`; MCP endpoint `https://mcp.instatus.com/mcp`). The intended integrations span Microsoft Dataverse, Azure Functions, GCP Cloud Run, Stripe webhooks and automated system health checks. This is a statement of intended scope, not independent verification that the integrations or public monitors are active.

## Draft Instatus snapshot

The supplied snapshot states that the page was UP with 15 total monitors, 7 DOWN and no DEGRADED or PAUSED monitors. The status of third-party endpoints must be confirmed by direct, authorized checks.

The supplied key components are:

| Component | Supplied status |
|---|---|
| intertechnumberlogythailand | OPERATIONAL |
| Stripe API | OPERATIONAL |
| Cloudflare Asia Bangkok edge | OPERATIONAL |
| Google Workspace Admin Console | OPERATIONAL |
| Google Cloud Console | OPERATIONAL |
| Instatus notification webhooks | OPERATIONAL |

## Recommended health checks

| Check | Target | Suggested control |
|---|---|---|
| Dataverse | `/api/data/v9.2` and health entity | Return 200 only after authentication and schema validation |
| Stripe webhook | Receiver endpoint | Verify signature and idempotency |
| AGENT365 core | `/healthz` on Cloud Run | Require structured healthy response |
| Pub/Sub | Topic and subscription lag | Alert on lag, dead-letter and backlog thresholds |
| Queue | Azure Service Bus queue and DLQ | Alert on queue depth, poison messages and retry exhaustion |
| Key secrets | Key Vault availability and reference health | Never expose secret values |
| CI/CD | GitHub Actions and Cloud Build | Signal failure and rollback state |

Intervals and severity thresholds must be set and tested against production usage. A 200 response should not be treated as healthy without schema and dependency checks.

## Production controls

- Use authorized credentials and least-privilege identities.
- Do not publish access tokens, client secrets, webhook secrets or private payloads.
- Redact PII and compliance records from public status and logs.
- Deduplicate alerts and define alert/clear conditions.
- Define stale, timeout and degraded states separately.
- Test private health dependencies without exposing internal endpoints publicly.
- Record monitor configuration changes and incident decisions in audit logs.

## Pending verification

1. Confirm page ID and status component IDs from an authorized Instatus account.
2. Recheck live component and monitor states through the Instatus UI or API.
3. Confirm that all recommended monitors exist and use the documented endpoints.
4. Replace the 2026-11-05 snapshot if it differs from current production status.
5. Confirm incident, maintenance and notification ownership before public use.
