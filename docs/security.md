# TenantOS Phase 1 Security Controls

## Tenant Resolution and Anti-Spoofing
- Tenant identity is derived server-side from the `Host` subdomain against `APP_BASE_DOMAIN`.
- Client-supplied `tenantId` or `databaseName` in query parameters, bodies, or custom headers cannot switch tenant context.
- Mismatched `X-Tenant` headers against a resolved `Host` subdomain are rejected with `403 TENANT_MISMATCH`.
- Inactive tenants are fail-closed (`403 TENANT_SUSPENDED`, `503 TENANT_NOT_READY`, `404 TENANT_NOT_FOUND`).

## Database and Model Isolation
- Database names are generated server-side from immutable `tenantId` values (`DATABASE_NAME_PATTERN`).
- Tenant Mongoose models bind per connection; global `mongoose.models` leakage is blocked.
- Connection cache failures never poison the cache or `inFlight` map; active connections (`inUse > 0`) cannot be evicted or closed mid-request.

## Output Sanitization and Secrets
- `GET /api/v1/tenants/current` returns only public workspace metadata (`slug`, `name`, `status`, and optional sanitized `branding`). Internal fields (`databaseName`, `provisioning`, `contactEmail`) are excluded.
- Branding validation enforces `#RRGGBB` colors and public `https://` logo URLs (blocking `http:`, `javascript:`, `data:`, loopback/private hosts, and credentials in URLs), and re-validates on output via `toPublicBranding()`.
- Secrets (`PLATFORM_ADMIN_KEY`, `JWT_SECRET`, connection URIs) live in gitignored `.env` files and are never committed to Git or pasted into chats.

## Known Phase 1 Limitations
- Authentication and RBAC middleware are not yet enforced in Phase 1 (ownership confirmation is required before Commit 15/29).
- Distributed Redis rate limiting and caching belong to Phase 2.
- Local `X-Tenant` fallback is restricted to non-production hosts and must remain disabled in production deployments.
