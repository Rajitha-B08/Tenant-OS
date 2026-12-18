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

Today `User.role` is a placeholder string (`"Viewer"`). The planned change, made on Day 10–11:

- Replace it with `roleId` (ObjectId referencing `Role`), required.
- New users get the tenant's default role (`isDefault: true`, initially Viewer).
- The JWT keeps a `role` claim for display only. **Authorization never trusts it.** The middleware already loads the user fresh on each request, so permissions will be read from the user's current role.

This is why role changes take effect immediately, without waiting for a token to expire.

## 5. Default roles (seeded per tenant on Day 10)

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
- These are starting points; the team can adjust the matrix before Day 10.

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
| RBAC-04 | A user can only assign roles whose permissions are a subset of their own, and can only create or edit roles within that limit (prevents privilege escalation). |
| RBAC-05 | A user cannot change their own role. |
| RBAC-06 | The last active Admin of a tenant cannot be deactivated or demoted. |
| RBAC-07 | A role that is assigned to users cannot be deleted until those users are reassigned. |
| RBAC-08 | Registration never accepts a role from the client; new users get the tenant's default role. |
| RBAC-09 | Authorization failures return `403`; unauthenticated requests return `401`. |

## 8. API preview (not final)

| Method | Endpoint | Permission | Day |
| --- | --- | --- | --- |
| GET | `/api/permissions` | `roles:read` | 16 |
| GET | `/api/roles` | `roles:read` | 11 |
| POST | `/api/roles` | `roles:create` | 15 |
| PUT | `/api/roles/:id` | `roles:update` | 16 |
| DELETE | `/api/roles/:id` | `roles:delete` | 16 |
| PUT | `/api/users/:id/role` | `roles:assign` | 11 |

## 9. Open decisions

| # | Question | Why it matters |
| --- | --- | --- |
| 1 | Who creates a tenant's first Admin, and when are its default roles seeded? | Tenant registration (Ajay, Day 3) must create the roles and the first Admin user together. |
| 2 | Do roles live in each tenant's database, or in the master database? | Recommended: the tenant's database, next to `User`. |
| 3 | Is a Permission collection wanted, or is the code catalogue enough? | Decides whether `Permission.js` stays. |
| 4 | Should the default role for new users be configurable per tenant? | The `isDefault` flag already allows it. |

## 10. Acceptance criteria

- Permission catalogue agreed with the team.
- Role schema fields, indexes and rules reviewed.
- Default role matrix confirmed.
- Open decisions 1–2 answered by Ajay.
- `config/permissions.js`, `models/Role.js` and `models/Permission.js` committed.