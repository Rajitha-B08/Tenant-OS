# TenantOS Authentication Ownership Gate & Identity Design (Commit 15/29)

## Ownership Gate Status
- **Workstream:** Tenant authentication & RBAC.
- **Status:** Conditional / pending written team-lead & instructor sign-off.
- **Conflict noted:** Earlier recorded notes listed auth/RBAC as excluded, whereas the latest backend brief assigns it to Ajay. Do not duplicate teammate work or merge unreviewed `app.js` auth wiring until ownership is confirmed.

## Token & Session Contract
- **Access tokens:** Short-lived signed JWTs (default TTL `15m`) with explicit algorithm verification (no `none` or algorithm confusion).
- **Required claims:** `sub` (opaque user ID), `tid` (canonical `tenantId`), `iss` (`JWT_ISSUER`), `aud` (`JWT_AUDIENCE`), `iat`, `exp`.
- **Forbidden claims:** Passwords, API keys, raw PII, mutable permission arrays, or database names.
- **Cross-tenant check:** Token `tid` must match the server-resolved `req.tenant.tenantId`; mismatches are rejected (`403`).

## Login, Registration & Invitation Flow
- **Tenant scoping:** Auth routes run behind `resolveTenant` so the tenant database is always derived server-side.
- **Invitation / activation:** Invited users start with `status: "invited"` and transition to `"active"` upon verification/activation.
- **Password handling:** Hash passwords with a current slow KDF/bcrypt/argon2 work factor; never log or return `passwordHash`.
- **Server-side re-verification:** Protected actions re-check active `Membership` and current `Role` permissions in the tenant database.

## Threat Assumptions & Boundaries
- A valid `Host` or `X-Tenant` header identifies only the requested workspace, never the caller's identity.
- Client-supplied `tenantId`, `databaseName`, `roleIds`, or `status` in request bodies/queries/headers are ignored or rejected.
- Global Mongoose models are forbidden for tenant `User` and `Membership` records.
