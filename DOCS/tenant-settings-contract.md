# Tenant Settings API: Proposed Contract

## What exists today

| Item | Where |
| --- | --- |
| `GET /api/v1/tenants/current` | Public. Returns `{ slug, name, status, branding? }` for the tenant in `X-Tenant`. Used for the login page and the theme. |
| `setTenantBranding(tenantId, input)` | `services/tenantBranding.service.js`. Validates and stores the branding. |
| `validateBranding` and the branding rules | `validators/` and `utils/branding.js`. Colour `#RRGGBB`; logo must be a public `https` address. |
| `scripts/setTenantBranding.js` | Command-line tool; described as temporary until a configuration API exists. |

## Proposed endpoint

| Method | Path | Guards | Purpose |
| --- | --- | --- | --- |
| PUT | `/api/v1/tenants/current/branding` | `resolveTenant`, `authenticate`, `requirePermission('settings:update')` | Set or clear the current tenant's branding |

Reading needs no new endpoint: the settings screen uses `GET /api/v1/tenants/current`, which already returns the branding and is safe to expose.

**Request**

```json
{ "primaryColor": "#0d9488", "logoUrl": "https://example.com/acme-logo.png" }
```

`logoUrl` may be `null` (no logo). Sending `null` instead of an object clears the branding.

**Success: `200`**

```json
{ "success": true, "data": { "branding": { "primaryColor": "#0d9488", "logoUrl": "https://example.com/acme-logo.png" } }, "requestId": "req_..." }
```

**Errors**

| Status | Code | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | A field breaks the branding rules (with `details`) |
| 401 | `AUTH_REQUIRED` / `INVALID_TOKEN` / `TOKEN_EXPIRED` | Not signed in |
| 403 | `FORBIDDEN` | Missing `settings:update` |
| 403 | `TENANT_MISMATCH` | The token belongs to another tenant |

## Rules for the server

| ID | Requirement |
| --- | --- |
| SET-01 | Validate every field on the server with the existing `validateBranding`; never trust the screen's checks. |
| SET-02 | The colour is stored lower-cased as `#rrggbb`; it ends up in CSS. |
| SET-03 | The logo must be a public `https` address (no `javascript:`, `data:`, private hosts or credentials in the URL). |
| SET-04 | Accept only `primaryColor` and `logoUrl`; ignore everything else (such as `plan`, `status`, `tenantId`). |
| SET-05 | Change only the tenant in `req.tenant`. |
| SET-06 | After a successful change, write an audit event. |

## Who sees what (default roles)

| Role | See the settings screen | Change branding |
| --- | :-: | :-: |
| Admin | ✔ | ✔ |
| Manager | ✔ (read-only) | |
| Viewer | | |

## Open questions

1. Is `PUT /api/v1/tenants/current/branding` the path Ajay wants?
2. Should the company **name** also be editable? There is no service for it yet, so the screen shows the name as read-only.
3. After a save, how does the app's theme refresh? The settings page calls an `onSaved` callback, which should trigger the tenant context to reload `GET /tenants/current`.
4. Is a logo upload planned? This version only accepts a link.