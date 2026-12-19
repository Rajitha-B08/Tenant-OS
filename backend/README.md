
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
