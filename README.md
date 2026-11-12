# Maestro AI

Maestro AI is one multi-tenant platform with **Maestro Mortgage** and **Maestro Realty** products. The Mortgage, Realty, and Complete offerings map to separate product entitlements; roles and permissions remain independent. Next.js/TypeScript/Tailwind, four independently deployed NestJS applications, FastAPI/Python 3.12/Pydantic, PostgreSQL, and RabbitMQ. **Synthetic fixtures only.**

Authentication, real borrower data, CRM/LOS connections, lender submissions, model calls, billing, and production deployment are outside this milestone.

## Windows PowerShell: setup and startup

Prerequisites: Docker Desktop running **Linux containers**, Docker Compose v2.24+, and Windows PowerShell 5.1+ or PowerShell 7. Allocate enough Docker memory for concurrent builds (8 GB recommended). Node/Python are not needed to start the containers.

```powershell
Set-Location D:\Maestro\maestro-ai
docker version
docker compose version

# Creates .env and random secrets; preserves existing nonempty values.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\New-LocalSecrets.ps1

docker compose config --quiet
# Supports both a fresh installation and the existing foundation data volume.
docker compose up --build --detach --wait --wait-timeout 240 postgres
docker compose exec -T postgres bash /opt/maestro/provision-realty.sh
docker compose up --build --detach --wait --wait-timeout 240
docker compose ps --all
```

The first build may take several minutes. The readiness timeout begins after building. The one-shot RabbitMQ bootstrap should exit 0; all long-running containers should be healthy.

| Application | Local URL |
| --- | --- |
| Maestro AI landing page | http://localhost:3000 |
| API gateway health | http://localhost:3001/health |
| Gateway v1 metadata | http://localhost:3001/api/v1 |
| Mortgage core health | http://localhost:3002/health |
| Integrations health | http://localhost:3003/health |
| Realty core health | http://localhost:3004/health |
| AI agents health | http://localhost:8000/health |
| RabbitMQ management | http://localhost:15672 |

RabbitMQ management username is `maestro_admin`; use the generated `RABBITMQ_ADMIN_PASSWORD` in your local `.env`. HTTP ports bind only to loopback. PostgreSQL and AMQP expose no host ports.

```powershell
Invoke-RestMethod http://localhost:3001/health
Invoke-RestMethod http://localhost:3002/health
Invoke-RestMethod http://localhost:3003/health
Invoke-RestMethod http://localhost:3004/health
Invoke-RestMethod http://localhost:8000/health
```

## Synthetic event and ownership smoke checks

The following standard-library scripts require Python 3.12+ as `python`. The host's Python 3.13 also works for these scripts; the AI service itself uses Python 3.12.

```powershell
python .\scripts\smoke.py
python .\scripts\verify-isolation.py
```

The smoke check verifies the landing page, health, service credential enforcement, rejection of client tenant context, a confirmed synthetic publication, a durable receipt, correlation propagation, and repeated publication with one receipt. Every run creates a new synthetic UUID.

The isolation check verifies all 24 service-role/database CONNECT combinations, checks for administrative flags, and proves Realty credentials cannot connect to the Mortgage database. It uses infrastructure admin access through `docker compose exec`; applications never receive that credential.

Product boundaries are GET /api/v1/mortgage/capabilities and GET /api/v1/realty/capabilities at the gateway. Both intentionally return 401 until production authentication exists. Only unit tests inject synthetic trusted identities; headers, service credentials, and environment switches cannot enable a test identity. There is no public entitlement-check API. Each core has a service-token-protected internal capabilities endpoint containing only static metadata.

Realty owns the realty_core database and receives no Mortgage database or RabbitMQ credentials. New local secrets are REALTY_DB_PASSWORD and REALTY_SERVICE_TOKEN. The secret script adds them without changing existing values. The additive provisioning script above preserves existing data and passwords and is safe to repeat. See [dual-product architecture](docs/product-architecture.md) for the catalog, shared identity model, authorization semantics, collaboration privacy, and future Stripe boundary.

## Automated builds and tests

For local Node checks install Node.js 22.15+. Use `npm.cmd` on Windows to avoid the `npm.ps1` execution-policy restriction.

```powershell
Set-Location D:\Maestro\maestro-ai
npm.cmd ci
npm.cmd run build
npm.cmd test
npm.cmd run typecheck
npm.cmd audit --omit=dev
```

Run pytest inside the specified Python 3.12 runtime without a host Python installation:

```powershell
docker build --target test --tag maestro-ai-agents-tests --file services/ai-agents/Dockerfile .
docker run --rm maestro-ai-agents-tests
```

Or install Python 3.12 and use a local virtual environment without activating a PowerShell script:

```powershell
py -3.12 -m venv services/ai-agents/.venv
.\services\ai-agents\.venv\Scripts\python.exe -m pip install -r services/ai-agents/requirements-dev.txt
Push-Location services/ai-agents
.\.venv\Scripts\python.exe -m pytest -q
Pop-Location
```

The Node lockfile fixes dependency resolution. Python direct dependencies and transitive constraints are pinned. See [verification results](docs/verification.md) for measured results and remaining dependency notices.

## Independent image builds

Each service has its own Dockerfile, entry point, and health check. Build from the repository root so the workspace lockfile and versioned contracts are available. No other running application is required to build an image.

```powershell
docker build --tag maestro-api-gateway --file apps/api-gateway/Dockerfile .
docker build --tag maestro-mortgage-core --file services/mortgage-core/Dockerfile .
docker build --tag maestro-realty-core --file services/realty-core/Dockerfile .
docker build --tag maestro-integrations --file services/integrations/Dockerfile .
docker build --tag maestro-ai-agents --file services/ai-agents/Dockerfile .
docker build --tag maestro-web --file apps/web/Dockerfile .
```

NestJS Dockerfiles also provide a test target:

```powershell
docker build --target test --tag maestro-integrations-tests --file services/integrations/Dockerfile .
docker run --rm maestro-integrations-tests
```

## Stop and troubleshoot

```powershell
docker compose logs --tail 100 api-gateway mortgage-core realty-core integrations ai-agents
docker compose logs --tail 100 postgres rabbitmq rabbitmq-bootstrap
docker compose stop
docker compose start
docker compose up --detach --wait --wait-timeout 240

# Removes this project's containers/networks, retaining data volumes:
docker compose down
```

Never remove data volumes as routine cleanup. PostgreSQL initialization runs only on a **new** volume; use the documented additive Realty provisioning command when upgrading an existing foundation volume. Editing database passwords in `.env` does not update existing roles; preserve them or rotate the corresponding role explicitly. Realty provisioning never rotates an existing password. The bootstrap reconciles RabbitMQ service users/topology, but an existing broker admin password also requires explicit rotation.

Do not share expanded `docker compose config` output; it contains secrets. Use `--quiet` for validation. Applications exit after broken broker connections or failed durable handoffs and are restarted by Compose. Database health failures produce 503.

[Architecture](docs/architecture.md) documents ownership, messaging, trust boundaries, and the Azure Container Apps direction. [AGENTS.md](AGENTS.md) defines future coding/security/testing requirements. GitHub Actions runs builds, unit tests, and Compose smoke/isolation checks; it does not deploy.
