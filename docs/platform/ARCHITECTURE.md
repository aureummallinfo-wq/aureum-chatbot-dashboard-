# Central Platform Architecture

## Runtime decision

The central platform remains one Next.js application using Route Handlers on stateless server functions. This matches the current synchronous HTTP workload, keeps the dashboard and API contracts on one release, and preserves exact-build promotion and rollback. The CRM outbox drain and operational monitor remain scheduled HTTP jobs. A queue or durable workflow is not required for the current controlled website launch because the Postgres outbox already supplies durable retry state.

```mermaid
flowchart TD
  Website["Aureum website widget"] --> Server["Central chatbot server"]
  Server --> DB["Dedicated Chatbot Database"]
  Server --> AI["Approved AI provider"]
  DB --> Worker["CRM outbox worker"]
  Worker --> CRM["CRM HTTPS receiver"]
  Server --> Ops["Protected control and operations APIs"]
  Server --> Studio["AI Studio governance APIs"]
```

## Component boundaries

| Component | Deployment model | Owns | Must not own |
|---|---|---|---|
| Central chatbot server | Next.js Route Handlers on stateless functions | Channel API, orchestration, policy, protected operations, AI Studio governance, scheduled workers | CRM tables, provider secrets in client code |
| Chatbot Database | Dedicated serverless PostgreSQL | Consent/session state, messages, turns, CRM outbox, operational events, incidents, Studio revisions/releases/audit | CRM pipeline, assignments, sales outcomes, integration secret values |
| Aureum CRM | Existing independent application/database | Leads, assignment, pipeline, tasks, site visits, sales outcomes | Chatbot prompts, transcripts, model traces |
| AI provider | Server-side API only | Model execution | Source-of-truth business facts or durable lead state |

## Data flow

1. The website sends an allowlisted, bounded request to the central server.
2. The central server validates consent and registration, then writes the conversation and `lead.registered` outbox event atomically to the Chatbot Database.
3. The outbox worker signs and sends the event to the CRM HTTPS receiver with a stable idempotency key.
4. The CRM owns the resulting lead and assignment state. The chatbot never connects to the CRM database.
5. Operational monitoring reads privacy-safe metrics from the Chatbot Database and creates incidents inside the same controlled platform boundary.

## Scaling boundary

Server functions remain stateless; durable state stays in PostgreSQL. This permits horizontal scaling without in-memory session affinity. Database access uses the serverless Neon driver and lazy initialization. The server and database should be placed in the same or nearest supported region. The configured `CHATBOT_SERVER_REGION` is compared with the active runtime region when the platform exposes one.

Future WhatsApp, Messenger, and Instagram adapters must call the same central conversation service. They must not create separate databases, policies, answer engines, or CRM write paths.
