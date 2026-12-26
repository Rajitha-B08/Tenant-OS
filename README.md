# Tenant-OS
A secure multi-tenant B2B SaaS platform featuring tenant-specific database isolation, dynamic subdomain routing, role-based access control (RBAC), white-label customization, and metered billing.

## Tenant provisioning

`POST /api/v1/tenants` creates a tenant and prepares its database. It needs the `X-Platform-Key` header (set `PLATFORM_ADMIN_KEY` in `.env`). Without a configured key the endpoint is switched off.

- The tenant is created as `provisioning` and becomes `active` only after every setup step succeeds.
- Sending the same request again (same slug and contact email) returns the existing tenant instead of creating another.
- If a step fails the response is `503 TENANT_PROVISIONING_FAILED`, the tenant stays `provisioning`, and the request can be repeated.
- Lifecycle events are stored in the `tenantEvents` collection in the master database.
