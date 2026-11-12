# Architecture

This milestone establishes explicit deployment, ownership, and trust boundaries. It handles no real customer or mortgage data and implements no user authentication.

The platform now has Mortgage and Realty product boundaries and Mortgage, Realty, and Complete commercial offerings. See [product architecture](product-architecture.md) for the shared tenant/identity model, entitlement rules, collaboration privacy, and future subscription design.

## Deployment units and data ownership

| Unit | Responsibility | Data and privileges |
| --- | --- | --- |
| Web | Next.js/TypeScript/Tailwind landing page | No backend secrets or database |
| API gateway | Public metadata and two product capability boundaries; identity resolver denies access until authentication exists | Stateless; two destination service tokens, no database/broker credentials |
| Mortgage core | Future authoritative mortgage workflows; synthetic publisher today | Owns mortgage_core database and role |
| Realty core | Future Realty workflows; health and internal capabilities today | Owns realty_core database and role; no Mortgage or AMQP credentials |
| Integrations | Future adapters; validates events and persists synthetic receipts today | Owns integrations database and role |
| AI agents | FastAPI/Pydantic boundary; health and disabled capabilities today | Owns ai_agents database and role; no mortgage access |
| PostgreSQL | Shared local server, isolated logical databases | Administrator access restricted to infrastructure |
| RabbitMQ | Durable event exchange, retry, and dead-letter queues | Per-service accounts in maestro vhost |
| RabbitMQ bootstrap | One-shot, idempotent topology/permissions provisioning | Broker admin access; no app receives it |

Each application has an independent Dockerfile and entry point. The root build context includes the workspace lockfile and shared contracts; it does not require building or running other applications. The gateway can start without the other services.

```mermaid
flowchart LR
  Browser --> Web
  Browser --> Gateway["Gateway: metadata and guarded product boundaries"]
  Gateway -.->|identity adapter required| Core
  Gateway -.->|identity adapter required| Realty["Realty core"]
  Realty --> RDB[("realty_core database")]
  Smoke["Local synthetic smoke client"] -->|service credential| Core["Mortgage core"]
  Core -->|confirmed v1 event| Rabbit["RabbitMQ"]
  Rabbit -->|manual acknowledgement| Integrations
  Integrations --> IDB[("integrations database")]
  Core --> CDB[("mortgage_core database")]
  AI["AI agents: isolated capabilities"] --> ADB[("ai_agents database")]
```

Solid lines show available foundation behavior. Dashed product routes remain denied by the runtime identity resolver; tests inject trusted synthetic contexts to exercise their policies. Customer data routes, model inference, and external connections are not implemented.

Database initialization revokes PUBLIC privileges and default-database CONNECT, assigns independent owners/passwords, and grants each public schema only to its owner. Service roles cannot create roles/databases and are not superusers. Applications never query another service's database.

Only integrations currently stores data: synthetic_event_receipts, keyed by (consumer_name, tenant_id, event_id). A single atomic INSERT records the receipt and entire synthetic side effect. ON CONFLICT leaves an existing receipt unchanged. Mortgage/Realty/AI databases are reserved and health-checked, without borrower/property/model tables. The additive Realty provisioning script supports existing volumes without removing data or rotating passwords.

Separate service databases do not isolate tenants. Authenticated tenant resolution, membership checks, tenant-scoped queries/constraints, and any row-level security must precede customer data. Startup CREATE TABLE IF NOT EXISTS is sufficient only for this fixture; use explicit versioned migrations and separate migration credentials before schema evolution or authoritative data.

## HTTP and trust boundaries

Business/internal endpoints use /api/v1. Operational GET /health remains unversioned for probes. Mortgage/integrations health verifies owned PostgreSQL access and an established AMQP channel; Realty and AI health verify their own databases. Dependency failures return 503.

Current endpoints:

- Gateway GET /api/v1: public foundation metadata; tenant routes disabled.
- Gateway GET /api/v1/mortgage/capabilities and /api/v1/realty/capabilities: product/permission guards; runtime requests return 401 pending authentication.
- Mortgage and Realty GET /api/v1/internal/capabilities: destination-token-protected metadata only.
- Mortgage POST /api/v1/internal/synthetic-events: accepts only optional UUID eventId. Tenant and payload are server-generated fixtures.
- Integrations GET /api/v1/internal/synthetic-events/:eventId: reads only the fixed synthetic tenant's receipt.
- AI GET /api/v1/internal/capabilities: reports that model calls and authoritative mutations are disabled.

Each internal destination has a separate random token, supplied as INTERNAL_SERVICE_TOKEN inside its container. Constant-time Bearer checks enforce this local service boundary. Missing credentials/configuration fail closed. The browser receives no tokens. The gateway holds only Mortgage/Realty destination tokens and forwards them on fixed, policy-guarded metadata paths. The smoke client is a trusted local operator holding destination credentials.

These credentials do not implement end-user authentication, identify callers individually, or establish tenant authority. Client tenant headers, event tenant/producer fields, and correlation IDs are not identity. The gateway exposes no arbitrary internal forwarding. Its product routes deny access until a verified resolver exists; buying Complete never bypasses permissions or authorizes automatic data sharing.

The backend uses a separate standard bridge network, allowing loopback host probes on Docker Desktop. Only web/gateway join the edge network. Development HTTP and management ports bind to loopback; PostgreSQL and AMQP have no published ports. Traffic inside this local network is unencrypted. Future deployment must use private ingress, TLS, managed secrets, and approved per-caller workload authentication (for example managed identities). Do not treat this local credential arrangement as the production identity system.

AI owns no mortgage credentials and has no authoritative mutation endpoint. Future AI output must be advisory and go through explicitly authorized core commands.

## Versioned events and delivery

Strict Zod schemas and inferred TypeScript types live in packages/contracts/src. Its build generates language-neutral schemas, including the unchanged synthetic-requested.v1.json. Future Python consumers must validate these schemas or generate matching Pydantic types. AI currently consumes no events.

The only active type/routing key is maestro.synthetic.requested.v1. Its envelope contains eventId, eventVersion=1, occurredAt, correlationId, producer, tenant context, and strict synthetic data. Invalid fields/versions are rejected; AMQP messageId, correlationId, contentType, and type must match the envelope. Breaking changes require a new version. The future maestro.realty.transaction.milestone-recorded.v1 schema is contract-only; no Realty broker user, queue, or publisher is provisioned yet.

The publisher uses persistent messages, durable exchanges/queues, mandatory routing, publisher confirms, and checks returned unroutable messages before returning success. A timeout is ambiguous; retry using the same event ID. No domain write accompanies publication. Before coupling an authoritative write with an event, introduce a transactional outbox in that service.

The integrations consumer uses prefetch 1, manual acknowledgements, and durable quorum queues:

| Queue | Exchange | Policy |
| --- | --- | --- |
| integrations.synthetic.v1 | maestro.events (topic) | Primary delivery |
| integrations.synthetic.v1.retry | maestro.retry (direct) | Five-second TTL; dead letters back to maestro.events |
| integrations.synthetic.v1.dead | maestro.dead-letter (direct) | Invalid/exhausted messages retained for operator inspection |

There are at most three ordinary processing attempts: initial, retry 1, retry 2, tracked by x-retry-count. Corrupt retry metadata exhausts the budget. Invalid messages go directly to the dead queue. The original delivery is acknowledged only after the database commit or a confirmed retry/dead-letter publication. A failed handoff exits without acknowledgement; the supervisor restarts and RabbitMQ redelivers. The main queue additionally limits crashed/unacknowledged broker redeliveries to five.

The main/retry policy enables quorum at-least-once dead lettering and reject-publish overflow, protecting the TTL handoff. A single local broker provides no multi-node availability. Dead letters have no automatic replay or expiry; inspection, retention, capacity limits, and controlled replay need operational design before sustained workloads.

Permissions are provisioned only by bootstrap:

- mortgage_publisher writes only maestro.events and the synthetic v1 topic key; cannot consume or configure topology.
- integrations_consumer reads only the main queue and writes only retry/dead-letter exchanges; cannot configure topology.
- AI, Realty, and gateway have no AMQP credentials.

Delivery is at least once with durable idempotent processing, not end-to-end exactly once. Future database effects must share a transaction with their inbox entry. Remote effects require provider idempotency/outbox/reconciliation; an inbox cannot make an external call atomic.

## Observability

Backend application logs are JSON with timestamp, level, service, message, and correlationId. Startup/infrastructure messages without request context use null. HTTP middleware accepts a bounded UUID correlation ID or creates one, returns x-correlation-id, and propagates context through logs. Core sends it in the event and AMQP properties; integrations stores it in the receipt and processing logs.

Application logs exclude credentials, authorization headers, request bodies, raw events, connection strings, and raw exception text. Infrastructure image logs retain their native format. Distributed trace exporters and metrics are future work. Correlation is diagnostic context, never authentication.

## Azure Container Apps direction

Each application image runs as an unprivileged user with stdout logging and health checks. Node has shutdown hooks and exits on broker loss so its supervisor can restart. No deployment resources are provisioned.

A future milestone must choose private ingress, workload identity, managed secret references, TLS, database/broker hosting, replication, backup/restore, resource limits, scaling, and dedicated startup/readiness/liveness semantics. The local Compose file is not a production deployment.

## Primary references

- [Next.js installation requirements](https://nextjs.org/docs/app/getting-started/installation)
- [NestJS version compatibility](https://docs.nestjs.com/faq/versions)
- [RabbitMQ reliability](https://www.rabbitmq.com/docs/reliability)
- [RabbitMQ dead-letter safety](https://www.rabbitmq.com/docs/dlx)
