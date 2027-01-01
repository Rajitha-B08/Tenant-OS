
## Health and error handling

- `GET /health` is a liveness check. It confirms the process is running.
- `GET /ready` is a readiness check. It returns 200 when all registered dependencies are reachable, or 503 if any is down.
- Every response includes a `requestId`, also sent in the `X-Request-Id` header.
- Errors use one format: `{ "success": false, "error": { "code", "message" }, "requestId" }`.
- Dependencies register a check with `registerReadinessCheck(name, fn)` from `src/services/health.service.js`.
- Run tests with `npm test`.

## Tenant registry (master database)

- Each tenant has an immutable `tenantId` (`tn_` + 24 hex characters) and a unique `slug` (the subdomain).
- The tenant database name is generated on the server from `tenantId`. Clients can never choose it.
- Statuses: `provisioning`, `active`, `suspended`, `deleting`, `deleted`.
- Slugs: 3 to 63 characters, lowercase letters, numbers and single hyphens, with reserved names such as `www` and `api` blocked.
- Request input is checked with `src/validators/tenant.validator.js`, which rejects unknown fields.

## Tenant registry service

`src/services/tenantRegistry.service.js` is the only place that reads and writes the tenant registry.

- `createTenant(input)` validates input and returns a new `provisioning` tenant. A taken slug gives `409 TENANT_SLUG_TAKEN`.
- `findTenantBySlug(slug)` and `findTenantByTenantId(id)` return a tenant or `null`.
- `resolveTenantBySlug(slug)` returns only an `active` tenant: suspended gives 403, provisioning gives 503, and unknown, deleting or deleted gives 404.
- `updateTenantStatus(tenantId, status)` follows `provisioning -> active <-> suspended -> deleting -> deleted`. Invalid moves give `409 INVALID_STATUS_TRANSITION`.

## Tenant provisioning

`POST /api/v1/tenants` creates a tenant and prepares its database. It needs the `X-Platform-Key` header (set `PLATFORM_ADMIN_KEY` in `.env`). Without a configured key the endpoint is switched off.

- The tenant is created as `provisioning` and becomes `active` only after every setup step succeeds.
- Sending the same request again (same slug and contact email) returns the existing tenant instead of creating another.
- If a step fails the response is `503 TENANT_PROVISIONING_FAILED`, the tenant stays `provisioning`, and the request can be repeated.
- Lifecycle events are stored in the `tenantEvents` collection in the master database.

## Tenant identification (X-Tenant)

The frontend reads the subdomain (`acme.localhost:5173` -> `acme`) and sends it as `X-Tenant: acme` on every tenant-level API call.

- `resolveTenant` (`src/middleware/tenantResolver.js`) validates the value, looks the tenant up by slug and sets a read-only `req.tenant`. Missing or malformed header: 400. Unknown tenant: 404. Suspended: 403. Still provisioning: 503.
- Needs `X-Tenant`: everything under `/api/v1/auth/...` and `GET /api/v1/tenants/current`.
- Does not need `X-Tenant`: `/`, `/health`, `/ready`, `/api/v1/health` and `POST /api/v1/tenants` (platform key).
- The header only chooses the tenant. Login tokens must carry the tenant ID and be checked against `req.tenant`.

## CORS

Allowed origins: those in `CORS_ORIGIN`, plus `http://localhost:5173` and any `*.localhost:5173` subdomain. Allowed request headers: `Content-Type`, `Authorization`, `X-Tenant`. Credentials are enabled.

## Auth routes

Auth routes are mounted at `/api/v1/auth`, behind `resolveTenant`.

## Tenant host parsing

`src/utils/tenantHost.js` reads the tenant slug from a `Host` value such as `acme.tenantos.local:5050`.

- `APP_BASE_DOMAIN` sets the domain tenants live under (default `localhost` outside production, required in production). An invalid value stops the app at startup.
- Accepted: uppercase letters, a port, surrounding spaces and a trailing dot.
- Rejected: the root domain, other domains, look-alikes such as `evil-tenantos.local`, nested names, reserved names (`www`, `api`), bad ports, URL tricks, header injection, null bytes, non-ASCII look-alike letters and IPv6 hosts.
- `parseTenantHost(host, baseDomain)` returns `{ ok: true, slug }` or `{ ok: false, reason }`. The slug only says which tenant was named. It is not proof of identity, and the tenant must still be looked up in the registry.

## Tenant connection manager

`src/services/tenantConnection.service.js` manages per-tenant Mongoose connections using `masterConnection.useDb(databaseName, { useCache: false })` with:

- Single-flight deduplication for concurrent first requests.
- Bounded LRU cache (`maxConnections: 50` default) and idle eviction.
- Active-request protection via `withTenantConnection(tenant, fn)`.
- Safe failure handling (failed connections never poison the cache).
- Operational metrics via `getTenantConnectionMetrics()`.
- Safe teardown via `closeTenantConnection(tenantId)` and `closeAllTenantConnections()`.

## Tenant branding

A tenant can have optional branding, which the frontend uses for its login page. `GET /api/v1/tenants/current` returns it as `data.branding`:

    { "primaryColor": "#0d9488", "logoUrl": "https://example.com/acme-logo.png" }

- The `branding` key is left out when a tenant has none, and the frontend uses its default theme.
- `primaryColor` must be `#RRGGBB` and is stored in lowercase.
- `logoUrl` is `null` or a public `https://` address. Other protocols, addresses with a username or password, IP addresses, `localhost`, `.local`/`.internal` hosts and addresses over 2048 characters are refused.
- The rules live in `src/utils/branding.js` and are checked in the request validator, in the database model and again when the response is built.
- `POST /api/v1/tenants` accepts an optional `branding` object. For an existing tenant use `node scripts/setTenantBranding.js <slug> <#RRGGBB> [logoUrl]` (or `--clear`).

## Tenant-scoped model factory

`src/models/tenant/index.js` and `src/services/tenantModels.service.js` bind tenant schemas (`User`, `Membership`, `Role`, `AuditLog`, `UsageEvent`) directly to the resolved tenant Mongoose connection from `tenantConnection.service.js`, avoiding global default-connection model leakage and providing idempotent per-connection index initialization.

## Tenant isolation tests

`tests/integration/tenantIsolation.test.js` and `tests/security/crossTenant.test.js` verify per-tenant database read/write isolation, concurrent connection safety, `Host`/`X-Tenant` mismatch rejection (`403 TENANT_MISMATCH`), non-overridable client tenant parameters, and suspended/malformed host rejections.

## Authentication identity design

Phase 2 begins with `docs/auth-design.md` (ownership gate and token/membership contract) and tenant-scoped `User` and `Membership` schemas (`src/models/tenant/User.js`, `src/models/tenant/Membership.js`) bound strictly per tenant connection.

## Tenant authentication service

`src/services/auth.service.js` and `src/controllers/auth.controller.js` implement `scrypt` password hashing, constant-time verification, generic login failures, active tenant membership checks, and audit logging scoped strictly to `req.tenant`.

## JWT verification middleware

`src/utils/jwt.js` and `src/middleware/auth.middleware.js` verify HS256 Bearer tokens with strict algorithm, expiration, issuer, audience, and claim checks, enforce `tid` matching against `req.tenant.tenantId`, and attach a frozen `req.auth` object.

## RBAC permission middleware

`src/models/tenant/Role.js` and `src/middleware/rbac.middleware.js` define connection-bound tenant roles and enforce server-side permission/role checks against active tenant memberships before attaching a frozen `req.rbac` context.

## RBAC routes

`src/routes/rbac.routes.js` exposes tenant-scoped role listing, role creation, and membership role assignment guarded by `requirePermission` and audited per tenant.

## Auth integration tests

`tests/auth.integration.test.js` verifies Bearer JWT rejection (missing, expired, tampered), cross-tenant token replay protection (`403`), per-tenant role isolation, and suspended-tenant enforcement.

## Rate limiting

`src/middleware/rateLimit.middleware.js` provides a tenant-scoped fixed-window rate limiter returning `429` with `Retry-After` and `X-RateLimit-*` headers.
