# Milestone verification

Verified locally on November 11, 2026 (America/Los_Angeles).

Host tools: Windows PowerShell, Node.js 22.15.1, npm 10.9.2, Docker 28.1.1, and Compose 2.35.1. The host has Python 3.13.3; AI tests ran inside the specified Python 3.12 image.

| Check | Actual result |
| --- | --- |
| npm.cmd run build | Passed: contracts, all three NestJS apps, and Next.js production build |
| npm.cmd test | Passed: 17 Jest tests plus 2 contract tests |
| npm.cmd run typecheck | Passed across all TypeScript applications |
| Python Docker test target | Built successfully with pinned constraints; 5 pytest tests passed |
| Docker application/infrastructure builds | All seven locally built images succeeded; RabbitMQ management image pulled successfully |
| Compose startup/readiness | Seven long-running containers healthy; RabbitMQ bootstrap exited 0 |
| Frontend HTTP | 200, Maestro AI landing-page content present |
| Backend health | All four returned 200; direct PowerShell probes also succeeded |
| Synthetic smoke | Publication, consumption, correlation, credential boundary, and replay checks passed |
| PostgreSQL ownership | All 15 role/database combinations passed; service roles have no admin flags |
| npm.cmd audit --omit=dev | Zero reported vulnerabilities in runtime dependencies |
| git diff --check | Passed |

The event smoke published a new synthetic UUID, then replayed it three times. Integrations logs showed one consumed event and three duplicates with the same correlation ID. PostgreSQL retained one unchanged receipt. No borrower data or external integrations were used.

The consumer tests cover invalid contracts/metadata, normal processing, duplicates, three-attempt retry limits, corrupt retry metadata, and a failed confirmed handoff that must remain unacknowledged. Retry/DLQ failure branches were tested with mocks; a live database-outage/TTL fault-injection drill was not performed.

During verification, Docker Desktop did not publish backend ports on an internal-only network. The final Compose configuration uses standard bridge networking, with all published ports bound to loopback. The smoke script uses IPv4 loopback and disables system proxies so local service credentials cannot be sent through a proxy.

## Remaining notices and verification limits

- npm audit reports 7 low-severity findings in the development-only Jest/ts-jest dependency chain, rooted in [deepmerge prototype poisoning](https://github.com/advisories/GHSA-gcqx-w48m-w2h4). The audit offers a breaking downgrade rather than a suitable forward fix. No forced downgrade was applied. Runtime images omit dev dependencies.
- Pytest emits one upstream Starlette/AnyIO BlockingPortal deprecation warning. All five tests pass.
- GitHub Actions is configured but has not run on GitHub in this workspace session.
- Frontend checks verified the production build and served HTML; no interactive browser or visual/accessibility audit was run.
- Production deployment, availability, load, recovery, identity/tenant authorization, and external integration behavior were not tested or implemented in this milestone.

The stack is left running for local review. Secrets are generated into ignored .env, data volumes are retained, and no changes were committed or pushed.
