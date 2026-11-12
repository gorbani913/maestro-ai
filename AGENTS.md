# Working on Maestro AI

## Scope and standards
- Inspect code, repository status, and relevant documentation before edits. Preserve unrelated changes.
- Do not commit, push, deploy, remove data, or rotate existing secrets unless requested.
- Use strict TypeScript for Node and Python 3.12/Pydantic for AI interfaces.
- Keep services independently buildable/deployable. Never introduce cross-service SQL or shared application databases.
- Shared contracts belong in packages/contracts; service implementation/persistence code does not.
- Prefer small modules, parameterized SQL, explicit dependencies, and clear failure behavior. Avoid speculative abstraction.

## Security and tenancy
- Use only synthetic fixtures. Real borrower records, model calls, external connections, lender submissions, and billing require new explicit scope.
- Never commit secrets, .env, credentials, or connection strings. Use environment configuration; protected routes must fail closed.
- Treat request headers, event fields, producer labels, correlation IDs, and tenant IDs as untrusted.
- Do not enable tenant routes before verified identity/membership and server-derived tenant context.
- Every future tenant-scoped query/constraint must include trusted tenant scope. Service ownership does not isolate tenants.
- Keep internal routes behind destination service credentials/private ingress. Never expose them through public gateway forwarding.
- AI may suggest actions but cannot mutate authoritative mortgage data directly or hold core database credentials.
- Do not log secrets, authorization headers, PII, payloads, raw exceptions, or connection strings.
- Preserve per-service database and RabbitMQ least-privilege permissions.
- Follow docs/product-architecture.md: Mortgage and Realty own separate domains/databases; Complete enables two entitlements, never a permission bypass.
- Keep identity fixtures in tests only. Production product routes deny access until verified identity/membership and authoritative entitlements exist.
- Cross-product access requires explicit source-owned grants and an allowlisted projection; never expose mortgage financial fields through Realty.

## APIs and event reliability
- Version application endpoints under /api/v1; keep /health probe-compatible.
- Version and validate events and AMQP metadata. Regenerate JSON Schema after contract changes.
- Propagate UUID correlation IDs through HTTP, logs, and events; never use them as identity.
- Use durable messages, mandatory routing, publisher confirms, manual acknowledgements, bounded retries, and dead-letter handling.
- Persist idempotency in the consumer's database; commit inbox and effects atomically.
- Add a transactional outbox before coupling an authoritative mutation to publication.
- Handle restarts/redelivery. Never claim exactly-once delivery from an inbox alone.
- Use explicit migrations before business schema evolution; do not expand startup DDL into a migration framework.

## Verification
- For Node changes run npm.cmd run build, npm.cmd test, and npm.cmd run typecheck (npm on Linux).
- For Python changes run pytest with Python 3.12, preferably the documented Docker test target.
- For container, contract, messaging, or database changes validate Compose, build/start the affected stack, then run scripts/smoke.py and scripts/verify-isolation.py.
- For contract changes run npm.cmd run build:contracts and keep generated JSON Schema synchronized.
- Test changed trust/reliability behavior: credentials, spoofed tenants, invalid contracts, duplicates, retries, and failed handoffs.
- Add meaningful tests for new behavior; avoid tests that mirror trivial presentation/configuration.
- Keep startup/architecture documentation and CI current.
- Report actual results and unresolved limits; never claim unrun checks passed.
- Never print .env or expanded Compose configuration. Do not delete volumes as routine cleanup.
