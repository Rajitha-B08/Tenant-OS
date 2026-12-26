# TenantOS Phase 1 Architecture

## Scope and Boundary
- **Project:** TenantOS multi-tenant B2B SaaS backend (`backend/`).
- **Phase 1 freeze:** Commits 1/29 through 14/29 (foundation, master tenant registry, idempotent provisioning, host/header tenant resolution, bounded LRU connection manager, connection-bound tenant models, and isolation tests).
- **Out of scope:** Frontend UI/React/CSS, and Phase 2 auth/RBAC/rate-limiting/caching/billing workstreams pending ownership confirmation.

## Databases and Isolation
- **Master database (`tenantos_master`):** Stores the tenant registry (`tenants`) and provisioning/audit events (`tenantEvents`).
- **Tenant databases (`tenant_<hex>`):** Server-derived database names generated from immutable `tenantId` (`tn_<hex>`). Never accepted from client request bodies, query strings, or headers.
- **Connection manager (`backend/src/services/tenantConnection.service.js`):** Uses `master.useDb(databaseName, { useCache: false })` with single-flight deduplication, bounded LRU caching, idle eviction, `inUse` active-request guards, safe teardown, and operational metrics.
- **Model factory (`backend/src/models/tenant/index.js`, `backend/src/services/tenantModels.service.js`):** Binds `User`, `Membership`, `Role`, `AuditLog`, and `UsageEvent` schemas strictly to the resolved tenant connection so models never leak onto Mongoose's global default registry.

## Request Lifecycle
1. Generate/propagate `X-Request-Id`.
2. Apply security/CORS headers and JSON body parsing.
3. For tenant-scoped routes (`resolveTenant` in `backend/src/middleware/tenantResolver.js`):
   - Parse `Host` against `APP_BASE_DOMAIN`.
   - In non-production/test, allow `X-Tenant` fallback on root/loopback hosts for local tooling and legacy tests.
   - Reject any `Host` / `X-Tenant` mismatch with `403 TENANT_MISMATCH`.
   - Verify active lifecycle status in the master registry (`404` unknown/deleted, `403` suspended, `503` provisioning).
   - Attach a frozen `req.tenant` context with sanitized public `branding`.
4. Execute route handlers against tenant-scoped connections/models and format responses with a consistent envelope.
