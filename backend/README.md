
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
