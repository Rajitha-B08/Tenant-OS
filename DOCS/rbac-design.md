# TenantOS RBAC Design: Roles and Permissions

## 1. Principles

1. **Deny by default.** A request is allowed only if the user's role explicitly grants the required permission.
2. **The server decides.** The frontend hides buttons for convenience, but every protected API enforces permissions itself.
3. **Permissions are defined in code; roles are data.** Developers add permissions; tenant admins combine them into roles.
4. **Roles belong to one tenant.** A role can never be seen, assigned or edited from another tenant. Roles live in the tenant's own database.
5. **One role per user.** Simpler to reason about and test. Multi-role support is a possible later extension.
6. **Nobody can grant what they don't have.** This blocks privilege escalation.

## 2. Permission model

A permission is a string key in the form `resource:action`.

| Key | Group | Allows |
| --- | --- | --- |
| `dashboard:view` | Dashboard | View the tenant dashboard |
| `users:read` | Users | View users and profiles |
| `users:invite` | Users | Invite new users |
| `users:update` | Users | Edit user details |
| `users:deactivate` | Users | Activate or deactivate accounts |
| `roles:read` | Roles | View roles and their permissions |
| `roles:create` | Roles | Create custom roles |
| `roles:update` | Roles | Edit custom roles |
| `roles:delete` | Roles | Delete custom roles |
| `roles:assign` | Roles | Assign roles to users |
| `settings:read` | Settings | View tenant settings |
| `settings:update` | Settings | Change tenant settings and branding |
| `usage:read` | Billing | View usage |
| `billing:read` | Billing | View billing details |
| `billing:manage` | Billing | Change plans and billing settings |

**Source of truth:** `backend/src/config/permissions.js`. Roles may only contain keys from this list, and the Role schema rejects anything else. There is no permission collection in the database: authorization reads the catalogue from code, and `requirePermission('...')` refuses to start the server if it is given a key that does not exist.

## 3. Role schema

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `tenantId` | String (required, immutable) | The registry's id (`tn_` + 24 hex), set by the server |
| `name` | String (2 to 50) | Display name, e.g. "Manager" |
| `nameKey` | String | Lower-cased `name`, set automatically; used for uniqueness; never returned by the API |
| `description` | String (max 200) | Optional |
| `permissions` | [String] | Catalogue keys; unknown keys rejected; duplicates removed |
| `isSystem` | Boolean | `true` for Admin, Manager, Viewer |
| `isDefault` | Boolean | Role given to new users |
| `createdAt`, `updatedAt` | Date | Automatic |

**Indexes**

- Unique `{ tenantId, nameKey }`: role names are unique per tenant, case-insensitively.
- Unique `{ tenantId }` where `isDefault = true`: at most one default role per tenant.

## 4. How users link to roles

- `User.roleId` (ObjectId referencing `Role`, in the same tenant database) is required.
- New users get the tenant's default role (`isDefault: true`, initially Viewer).
- The JWT keeps a `role` claim (the role's name) for display only. **Authorization never trusts it.** The `authenticate` middleware loads the user and their role on each request and exposes `req.user.permissions`.

This is why role changes take effect immediately, without waiting for a token to expire.

## 5. Default roles (`config/defaultRoles.js`)

| Permission | Admin | Manager | Viewer |
| --- | :-: | :-: | :-: |
| `dashboard:view` | ✔ | ✔ | ✔ |
| `users:read` | ✔ | ✔ | ✔ |
| `users:invite` | ✔ | ✔ | |
| `users:update` | ✔ | ✔ | |
| `users:deactivate` | ✔ | | |
| `roles:read` | ✔ | ✔ | |
| `roles:create` / `roles:update` / `roles:delete` | ✔ | | |
| `roles:assign` | ✔ | | |
| `settings:read` | ✔ | ✔ | |
| `settings:update` | ✔ | | |
| `usage:read` | ✔ | ✔ | ✔ |
| `billing:read` | ✔ | ✔ | |
| `billing:manage` | ✔ | | |

- **Admin** always holds *every* permission in the catalogue. Seeding re-syncs it whenever permissions are added.
- **Viewer** is the default role for new users (lowest privilege).
- System roles are re-synced from `config/defaultRoles.js` whenever roles are seeded, so they cannot drift.

**Where roles get created**

| When | How |
| --- | --- |
| A tenant is created | The provisioning step `prepare-auth-data` (`services/authProvisioning.service.js`) builds the indexes and seeds the roles. |
| First registration in an older tenant | `getDefaultRole()` seeds the roles on first use. |
| By hand, for one tenant | `node scripts/seed-tenant-auth.js <slug>` |

**The first Admin** is created by `POST /api/v1/auth/bootstrap-admin` (platform key; works once per tenant). It is the only way to get an Admin without another Admin's help.

## 6. Authorization flow

```mermaid
sequenceDiagram
    participant C as Client
    participant R as resolveTenant
    participant A as authenticate
    participant P as requirePermission
    participant H as Route handler

    C->>R: request + X-Tenant + Bearer token
    R->>A: req.tenant
    A->>A: verify JWT, match tenant, load user and role from the tenant database
    A->>P: req.user (role, permissions)
    P-->>C: 403 FORBIDDEN if the permission is missing
    P->>H: allowed
    H-->>C: response
```

Usage on a route:

```js
router.get('/', authenticate, requirePermission('roles:read'), listRoles);
```

A short-lived per-tenant role cache could be added later if the extra lookup becomes a cost. It would have to be cleared when a role changes.

## 7. Security rules

| ID | Rule |
| --- | --- |
| RBAC-01 | Every role and user query runs in the tenant's own database and is filtered by `tenantId`; a record from another tenant is treated as not found. |
| RBAC-02 | System roles cannot be renamed, deleted, or have their permissions edited (Admin always keeps all permissions). |
| RBAC-03 | A role can only contain permissions from the catalogue. |
| RBAC-04 | A user can only assign roles whose permissions are a subset of their own, cannot change the role of a user who holds permissions they lack, and can only create or edit roles within that limit (prevents privilege escalation). |
| RBAC-05 | A user cannot change their own role. |
| RBAC-06 | The last active Admin of a tenant cannot be demoted. |
| RBAC-07 | A role that is assigned to users cannot be deleted until those users are reassigned. |
| RBAC-08 | Registration never accepts a role from the client; new users get the tenant's default role. |
| RBAC-09 | Authorization failures return `403`; unauthenticated requests return `401`. |
| RBAC-10 | The first Admin can only be created through the platform-key route, once per tenant. |

RBAC-02, RBAC-07 and the "deactivate" half of RBAC-06 belong to the custom-role and user-management endpoints, which are not built yet.

## 8. API

**Base path:** `/api/v1`. Responses use the platform envelope `{ success, data, requestId }`. All routes run behind `resolveTenant`, so every call needs `X-Tenant`.

| Method | Endpoint | Permission | Status |
| --- | --- | --- | --- |
| GET | `/api/v1/roles` | `roles:read` | Implemented |
| PUT | `/api/v1/users/:id/role` | `roles:assign` | Implemented |
| POST | `/api/v1/roles` | `roles:create` | Planned |
| PUT | `/api/v1/roles/:id` | `roles:update` | Planned |
| DELETE | `/api/v1/roles/:id` | `roles:delete` | Planned |
| GET | `/api/v1/permissions` | `roles:read` | Planned |

### 8.1 `GET /api/v1/roles`

**Success: `200`**

```json
{
  "success": true,
  "data": {
    "roles": [
      { "id": "…", "name": "Admin", "description": "…", "permissions": ["dashboard:view", "…"], "isSystem": true, "isDefault": false }
    ]
  },
  "requestId": "req_..."
}
```

Only the caller's tenant's roles are returned, sorted by name.

### 8.2 `PUT /api/v1/users/:id/role`

**Request:** `{ "roleId": "<role ObjectId>" }`

**Success: `200`**

```json
{
  "success": true,
  "data": {
    "changed": true,
    "previousRole": "Viewer",
    "user": { "id": "…", "name": "…", "email": "…", "role": "Manager" }
  },
  "requestId": "req_..."
}
```

`changed` is `false` when the user already had that role.

| Status | Code | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Malformed user id or role id |
| 401 | `AUTH_REQUIRED` / `INVALID_TOKEN` / `TOKEN_EXPIRED` | Not authenticated |
| 403 | `FORBIDDEN` | Caller lacks `roles:assign` |
| 403 | `TENANT_MISMATCH` | The token belongs to another tenant |
| 403 | `CANNOT_CHANGE_OWN_ROLE` | Target is the caller (RBAC-05) |
| 403 | `ROLE_EXCEEDS_PERMISSIONS` | New role has permissions the caller lacks (RBAC-04) |
| 403 | `TARGET_OUTRANKS_ACTOR` | Target's current role has permissions the caller lacks (RBAC-04) |
| 404 | `USER_NOT_FOUND` / `ROLE_NOT_FOUND` | Missing, or belongs to another tenant (RBAC-01) |
| 409 | `LAST_ADMIN` | Would leave the tenant with no active Admin (RBAC-06) |

Every successful change is written to the server log as an `[audit] role changed` entry (who, whom, from, to).

**Known limitations**

- Two Admins demoting each other at the exact same moment could both pass the last-Admin check, and two simultaneous bootstrap requests could both pass the "no Admin yet" check. Making them atomic needs a database transaction, a candidate for the security audit.
- `/api/v1/users` is shared with future user and employee endpoints. They can share the prefix, but must not define the same path as `/:id/role`.

## 9. Decisions and open items

**Decided**

| # | Question | Decision |
| --- | --- | --- |
| 1 | Who creates a tenant's first Admin? | The platform-key bootstrap route (`provisionTenantAdmin`). |
| 2 | Where do roles live? | In each tenant's own database, next to users. |
| 3 | Is a Permission collection needed? | No. The code catalogue is enough; the model was removed. |
| 4 | Is the default role configurable per tenant? | The `isDefault` flag allows it; no endpoint yet. |

**Still open**

| # | Item |
| --- | --- |
| A | Custom roles: create, edit, delete endpoints, and the permission list endpoint |
| B | User management: invitations, deactivation, and the matching `users:*` endpoints |
| C | An atomic guard for the last-Admin and first-Admin checks |

## 10. Acceptance criteria

| Criterion | Status |
| --- | --- |
| Permission catalogue agreed and enforced at startup | Done |
| Role schema, indexes and rules reviewed | Done |
| Default role matrix confirmed | Done |
| Per-tenant roles, seeded at provisioning | Done (needs a live check with real MongoDB) |
| Role listing and assignment with all escalation rules | Done, tested |
| Tests for permissions, assignment, routes and cross-tenant isolation | Done (`node --test`) |