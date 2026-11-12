# Maestro AI dual-product architecture

Maestro AI is one multi-tenant SaaS platform with two independently owned business domains: **Maestro Mortgage** and **Maestro Realty**. This milestone establishes their contracts and isolation, not working borrower/property applications.

## Commercial catalog

The authoritative code catalog is PRODUCT_CATALOG in packages/contracts/src/products.ts.

| Offering ID | Commercial name | Tenant product entitlements |
| --- | --- | --- |
| mortgage | Maestro Mortgage | mortgage |
| realty | Maestro Realty | realty |
| complete | Maestro Complete | mortgage and realty |

Complete is a commercial offering, not a third product, service, permission, or administrative role. Purchasing either product never grants access to the other. Purchasing Complete makes both available to a tenant; users still need permissions for each operation.

Offerings currently have no prices, checkout endpoints, subscription persistence, seat counts, or billing integration. This catalog does not imply that any customer-facing workflows are enabled.

## Shared tenant and identity model

A future platform control plane owns tenants, identities, tenant memberships, role assignments, entitlement state/revisions, and subscription references. The same subject may belong to multiple tenants and use both products. A subject's membership and product permissions are resolved separately within the selected tenant.

No new control-plane service or database is introduced now. The shared contracts define the boundary; the gateway has an injectable TrustedIdentityResolver whose production implementation returns no identity. Before implementing authentication, choose the control-plane persistence and identity adapter explicitly. Mortgage and Realty must consume verified context through APIs or signed service assertions, never query a shared identity database directly.

TrustedAccessContext contains:

- Verified subjectId and tenantId.
- Active/suspended tenant membership.
- A tenant-bound version-1 entitlement snapshot: product IDs, monotonic revision, and validUntil.
- Effective product-scoped permissions derived by the server from tenant membership/role assignments.

Schema validation checks shape, not trust. A perfectly valid client-supplied object is still not authoritative. Neither a tenant header, claimed subscription, role label, producer field, nor possession of a backend service credential creates a user identity.

Roles are assignment conveniences mapping to effective permissions. Entitlements describe what a tenant purchased. An administrative role does not bypass product entitlement, tenant membership, resource scope, or collaboration checks. The current code does not implement role storage or role-to-permission resolution.

## Product authorization semantics

evaluateProductAccess is a pure shared policy function, not an HTTP endpoint. Access requires all of:

1. A server-resolved context with a valid schema.
2. An active membership in the requested tenant.
3. An entitlement snapshot for that same tenant.
4. An unexpired snapshot.
5. The requested product in the snapshot.
6. The exact requested permission, belonging to the same product namespace.
7. For future data endpoints, a resource-level decision within that trusted tenant.

The current capability routes contain no resource or customer data; item 7 is a requirement for future domain work, not an implemented resource authorization system.

Missing identity yields HTTP 401 at the gateway; a resolved context failing policy yields 403. The existing safe error filter returns generic rejection messages. Do not expose tenant subscription details through an unauthenticated entitlement-check endpoint.

Revision supports future monotonic updates, replay rejection, and cache invalidation. The context resolver must reject stale or revoked snapshots against the authoritative source; a revision number alone cannot prove freshness. Expiry bounds any future cache lifetime. There is currently no entitlement database, cache, webhook consumer, or subscription service.

The gateway's synthetic identities are injected through Nest dependency overrides **inside tests only**. There is no fixture header, fixture token, development-mode bypass, or production environment switch that enables them.

## Service and database ownership

| Boundary | Owned responsibilities | Owned database |
| --- | --- | --- |
| Mortgage Core | Borrowers/leads, pipeline, applications, lender/underwriting preparation, mortgage referral records | mortgage_core |
| Realty Core | Buyers/sellers, listings, leads, transactions/escrow, showings/follow-ups, Realty referral records | realty_core |
| Integrations | Tenant- and product-scoped provider connection state, adapter execution, inbound/outbound deduplication | integrations |
| AI agents | Isolated assistive execution and future product-specific tool policies; no authoritative domain mutations | ai_agents |
| API gateway | Identity resolution boundary, product policy enforcement, explicit product routes | None |
| Web | Shared future shell/product navigation; existing landing page unchanged | None |

The listed business responsibilities are ownership plans. No real borrower, listing, transaction, external connection, or model feature is implemented. Shared infrastructure does not confer shared data access.

Realty has its own PostgreSQL owner/login/password and no Mortgage database credentials. PUBLIC privileges are revoked. Cross-service SQL, foreign-table shortcuts, and shared domain tables are prohibited. The isolation verifier checks all 24 service-role/database combinations and attempts an actual Realty-to-Mortgage login, which must fail.

Only integrations currently persists synthetic receipts. Realty does not create speculative property/transaction tables. Its /health checks its own database, while internal capabilities return static service metadata.

For existing PostgreSQL volumes, run the additive provision-realty.sh inside the updated PostgreSQL container. It creates a missing role/database, validates ownership, and sets database/schema privileges. Repeating it preserves existing role passwords and data. Fresh initialization invokes the same script. Never remove volumes to add a product.

## API gateway routing and service credentials

| Gateway path | Required product / permission | Fixed upstream |
| --- | --- | --- |
| GET /api/v1/mortgage/capabilities | mortgage / mortgage.capabilities.read | Mortgage /api/v1/internal/capabilities |
| GET /api/v1/realty/capabilities | realty / realty.capabilities.read | Realty /api/v1/internal/capabilities |

The runtime identity resolver denies both routes with 401 until authentication is implemented. The existing public /api/v1 metadata and /health responses remain unchanged. There is no public catalog/entitlement oracle, generic proxy, financial-data route, or Complete bypass.

The gateway receives separate Mortgage and Realty destination service tokens through environment variables. It forwards only its own selected destination credential and the correlation ID. It never forwards client authorization, tenant, entitlement, role, or arbitrary headers. Destination URLs come only from configuration. The client uses a fixed path, rejects redirects, has a three-second timeout, and validates a strict product/service response before returning it. Extra fields, including unexpected mortgage data, fail closed.

Service capabilities contain only product, service, and customerDataEnabled=false. A service token proves a local service boundary, not tenant membership or entitlement. Any future domain command must also validate trustworthy caller/tenant context and domain permissions at the receiving service; the present token-only metadata endpoint is not a template for customer data authorization.

Realty and Mortgage are independently buildable/deployable. No gateway business request may access either database directly. The gateway health probe remains stateless and does not require either core service to be online.

## Cross-product collaboration and financial privacy

Complete does not automatically share records, even when the same person uses both products. A common tenant, subject ID, contact email, or referral partner never implies consent to share borrower finances.

The version-1 collaboration grant contract permits only a **referral summary** for one same-tenant recipient, resource, direction, and expiry. evaluateCollaborationAccess additionally requires the tenant to hold both products, the recipient's target-product referral permission, matching tenant/recipient/resource/scope, an unexpired grant, and no revocation.

Grants must be loaded from a trusted source-owned grant store after verifying the grantor's authority; never accept a grant object from the requester. The pure policy function validates the decision inputs, not grant provenance. Grant creation, storage, revocation APIs, audit persistence, recipient delivery, and actual referral projections remain unimplemented. No current HTTP route shares data.

Future sharing must return an explicit allowlisted projection containing only approved referral coordination data. Borrower income, assets, liabilities, credit reports/scores, financial documents, full applications, and underwriting details are excluded. Labeling a payload referral-summary does not sanitize it; projection code must validate the actual fields. Any future financial sharing requires a separately reviewed authorization/consent policy and contract. Never expand the existing summary scope silently.

Both products can own independent references to the same real-world person without pooling their domain records. Cross-tenant collaboration is denied by this contract and requires a separate design.

## Events and shared infrastructure

Both products use the existing RabbitMQ infrastructure and future versioned bindings on maestro.events. No second broker is needed. The existing maestro.synthetic.requested.v1 schema, topic, publisher, consumer, retry policies, and receipt behavior remain intact.

The new contract-only event is maestro.realty.transaction.milestone-recorded.v1:

- UUID eventId, tenantId, correlationId, and transactionId.
- Version 1, producer realty-core, product realty.
- Timestamp and milestone: opened, inspection-completed, escrow-opened, or closed.
- Classification realty-operational.
- Strict payload with no borrower financial fields.

Source schemas are in packages/contracts/src; npm run build:contracts emits language-neutral JSON Schemas for entitlements, collaboration grants, and the Realty event alongside the unchanged synthetic schema.

No Realty publisher, queue, consumer, or AMQP credentials are provisioned before a workflow exists. Future provisioning must use separate least-privilege publisher credentials and explicit topic/queue permissions. No Realty consumer may subscribe broadly to mortgage topics. A tenant field and producer string are descriptive data, not authorization; consumers must authenticate the publishing boundary, validate contracts, establish tenant scope, and use durable idempotency.

Before a domain mutation emits events, add its transactional outbox. Preserve correlation propagation, mandatory routing, publisher confirms, bounded retries, durable deduplication, and dead letters. Event subscribers are independent domain projections, never cross-service database readers.

Integrations must scope each connection/job by tenant and product, enforce provider permission boundaries, and avoid attaching mortgage payloads to Realty work. AI must similarly select product-scoped tools and input projections; buying both products does not authorize a model to aggregate both domains' sensitive data.

## Future Stripe subscriptions

The platform subscription owner will map verified provider subscription state to the internal offering catalog. Keep provider customer/subscription/price identifiers separate from product IDs and permission names.

A future implementation must verify provider callbacks, resolve tenant ownership from trusted stored mappings, deduplicate provider events, handle retries/out-of-order changes, apply cancellation/payment/grace policies, and publish versioned entitlement changes with monotonic revisions. A client checkout selection or unverified provider metadata must never grant access. Domain services must depend on internal entitlement contracts, not call Stripe in every authorization check.

Prices, payment handling, webhooks, subscription state machines, reconciliation, and billing deployment are deliberately absent.

## Verification and next boundary

Tests exercise the offering/product matrix, permission separation, expired/foreign-tenant contexts, explicit collaboration grants, denial of financial scopes, fixed credential selection, strict downstream projections, and disabled runtime identity resolution. Realty HTTP tests prove no mortgage data routes exist. The live smoke checks both internal credentials and confirms public product routes reject spoofed identities; database checks independently enforce the storage boundary.

No production identity, customer data, billing, external integrations, AI calls, dashboard, or deployment is added. The next milestone must implement verified identity/membership and source-owned entitlement persistence before enabling tenant-facing domain workflows.
