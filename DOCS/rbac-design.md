# TenantOS RBAC Design: Roles and Permissions

## 1. Principles

1. **Deny by default.** A request is allowed only if the user's role explicitly grants the required permission.
2. **The server decides.** The frontend hides buttons for convenience, but every protected API enforces permissions itself.
3. **Permissions are defined in code; roles are data.** Developers add permissions; tenant admins combine them into roles.
4. **Roles belong to one tenant.** A role can never be seen, assigned or edited from another tenant.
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

**Source of truth:** `backend/src/config/permissions.js`. Roles may only contain keys from this list, and the Role schema rejects anything else.

**Permission collection (optional):** `models/Permission.js` mirrors the catalogue so it can be seeded into a database. Authorization never reads it. If it adds no value to the project, it can be deleted without affecting anything else.

## 3. Role schema

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `tenantId` | ObjectId (required) | Owning tenant, set by the server |
| `name` | String (2–50) | Display name, e.g. "Manager" |
| `nameKey` | String | Lower-cased `name`, set automatically; used for uniqueness |
| `description` | String (max 200) | Optional |
| `permissions` | [String] | Catalogue keys; unknown keys rejected; duplicates removed |
| `isSystem` | Boolean | `true` for Admin, Manager, Viewer |
| `isDefault` | Boolean | Role given to new users |
| `createdAt`, `updatedAt` | Date | Automatic |

**Indexes**

- Unique `{ tenantId, nameKey }`: role names are unique per tenant, case-insensitively.
- Unique `{ tenantId }` where `isDefault = true`: at most one default role per tenant.

## 4. How users link to roles

`User.role` (a placeholder string) was replaced on Day 10:

- `roleId` (ObjectId referencing `Role`), required.
- New users get the tenant's default role (`isDefault: true`, initially Viewer).
- The JWT keeps a `role` claim (the role's name) for display only. **Authorization never trusts it.** The `authenticate` middleware loads the user and their role on each request and exposes `req.user.permissions`.

This is why role changes take effect immediately, without waiting for a token to expire.

## 5. Default roles (implemented Day 10, `config/defaultRoles.js`)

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

- **Admin** always holds *every* permission in the catalogue. The seed process re-syncs it whenever permissions are added.
- **Viewer** is the default role for new users (lowest privilege).
- System roles are re-synced from `config/defaultRoles.js` whenever roles are seeded, so they cannot drift.
- Tenants created before RBAC get their roles lazily the first time a user registers.

## 6. Authorization flow (planned)

```mermaid
sequenceDiagram
    participant C as Client
    participant A as authenticate (Day 5/8)
    participant P as requirePermission (Day 17)
    participant H as Route handler

    C->>A: request + Bearer token
    A->>A: verify JWT, match tenant, load user
    A->>P: req.user (with roleId)
    P->>P: load role in this tenant, check permission key
    P-->>C: 403 FORBIDDEN if missing
    P->>H: allowed
    H-->>C: response
```

Usage on a route (Day 17–20):

```js
router.post('/users/invite', authenticate, requirePermission('users:invite'), invite);
```

If many requests load the role from the database each time, a short-lived per-tenant cache can be added later. It must be cleared when a role changes.

## 7. Security rules

| ID | Rule |
| --- | --- |
| RBAC-01 | Every role query is scoped by `tenantId`; a role from another tenant is treated as not found. |
| RBAC-02 | System roles cannot be renamed, deleted, or have their permissions edited (Admin always keeps all permissions). |
| RBAC-03 | A role can only contain permissions from the catalogue. |
| RBAC-04 | A user can only assign roles whose permissions are a subset of their own, cannot change the role of a user who holds permissions they lack, and can only create or edit roles within that limit (prevents privilege escalation). |
| RBAC-05 | A user cannot change their own role. |
| RBAC-06 | The last active Admin of a tenant cannot be deactivated or demoted. |
| RBAC-07 | A role that is assigned to users cannot be deleted until those users are reassigned. |
| RBAC-08 | Registration never accepts a role from the client; new users get the tenant's default role. |
| RBAC-09 | Authorization failures return `403`; unauthenticated requests return `401`. |

## 8. API

| Method | Endpoint | Permission | Day | Status |
| --- | --- | --- | --- | --- |
| GET | `/api/roles` | `roles:read` | 11 | Implemented |
| PUT | `/api/users/:id/role` | `roles:assign` | 11 | Implemented |
| POST | `/api/roles` | `roles:create` | 15 | Planned |
| PUT | `/api/roles/:id` | `roles:update` | 16 | Planned |
| DELETE | `/api/roles/:id` | `roles:delete` | 16 | Planned |
| GET | `/api/permissions` | `roles:read` | 16 | Planned |

### 8.1 `GET /api/roles`

**Success: `200`**: `{ "roles": [ { "id", "name", "description", "permissions": [...], "isSystem", "isDefault", ... } ] }`, only roles of the caller's tenant.

### 8.2 `PUT /api/users/:id/role`

**Request:** `{ "roleId": "<role ObjectId>" }`

**Success: `200`**: `{ "message": "Role updated successfully", "user": { "id", "name", "email", "role" } }` (message is "User already has this role" when nothing changed).

| Status | Code | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Malformed user id or role id |
| 401 | `AUTH_REQUIRED` / `INVALID_TOKEN` / `TOKEN_EXPIRED` | Not authenticated |
| 403 | `FORBIDDEN` | Caller lacks `roles:assign` |
| 403 | `CANNOT_CHANGE_OWN_ROLE` | Target is the caller (RBAC-05) |
| 403 | `ROLE_EXCEEDS_PERMISSIONS` | New role has permissions the caller lacks (RBAC-04) |
| 403 | `TARGET_OUTRANKS_ACTOR` | Target's current role has permissions the caller lacks (RBAC-04) |
| 404 | `USER_NOT_FOUND` / `ROLE_NOT_FOUND` | Missing, or belongs to another tenant (RBAC-01) |
| 409 | `LAST_ADMIN` | Would leave the tenant with no active Admin (RBAC-06) |

Every successful change is written to the server log as an `[audit] role changed` entry (who, whom, from, to).

**Known limitation:** two Admins demoting each other at the exact same moment could both pass the last-Admin check. Making that fully atomic needs a database transaction, which is a candidate for the Day 26 security audit.

## 9. Open decisions

| # | Question | Why it matters |
| --- | --- | --- |
| 1 | ~~Who creates a tenant's first Admin?~~ **Proposed answer (Day 10):** tenant registration calls `provisionTenantAdmin(models, {...})` in `services/tenantProvisioning.js`, which seeds the default roles and creates the first user as Admin. Needs Ajay's agreement. | Only server-side code may create an Admin without another Admin. |
| 2 | Do roles live in each tenant's database, or in the master database? | Recommended: the tenant's database, next to `User`. |
| 3 | Is a Permission collection wanted, or is the code catalogue enough? | Decides whether `Permission.js` stays. |
| 4 | Should the default role for new users be configurable per tenant? | The `isDefault` flag already allows it. |

## 10. Acceptance criteria

- Permission catalogue agreed with the team.
- Role schema fields, indexes and rules reviewed.
- Default role matrix confirmed.
- Open decisions 1–2 answered by Ajay.
- `config/permissions.js`, `models/Role.js` and `models/Permission.js` committed.